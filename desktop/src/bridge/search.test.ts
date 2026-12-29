// Konformitet for lokalt søk: scenariene i `conformance_search.json` (samme fil kjøres mot ekte indeks i
// `core/.../fjell_v1_tests/search.rs`). Kjernen er sannheten: avviker mocken, rettes mocken (ikke fixturen).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MockBridge } from "./mock-bridge";
import { searchAssets, type SearchAsset } from "./mock-search";
import type { SearchKindCode, SearchQuery } from "./types-search";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "core", "crates", "fjell-core", "src", "api", "fjell_v1_tests", "conformance_search.json");

interface Fixture {
  version: number;
  assets: { path: string; taken: number; bytes: number; camera: boolean | null; kinds: SearchKindCode[] }[];
  cases: { name: string; query: Record<string, unknown>; names: string[]; total: number }[];
}
const fx = JSON.parse(readFileSync(FIXTURE, "utf8")) as Fixture;
const library: SearchAsset[] = fx.assets.map((a, i) => ({
  asset: i + 1, path: a.path, takenAt: a.taken, width: 4000, height: 3000, bytes: a.bytes, camera: a.camera, kinds: a.kinds,
}));

describe("lokalt søk: konformitet med kjernen", () => {
  expect(fx.version).toBe(1);
  for (const c of fx.cases) {
    it(c.name, () => {
      const page = searchAssets(library, c.query as SearchQuery);
      expect(page.hits.map((h) => h.name)).toEqual(c.names);
      expect(page.total).toBe(c.total);
      expect(page.totalCapped).toBe(false);
    });
  }
});

describe("MockBridge.searchPhotos", () => {
  const mock = (): MockBridge => new MockBridge({ now: () => Date.UTC(2026, 10, 14) });

  it("finner bilder på filnavn og mappe og viser høyst én side", async () => {
    const b = mock();
    const all = await b.searchPhotos({});
    expect(all.total).toBeGreaterThan(20);
    expect(all.hits).toHaveLength(all.total);
    const page = await b.searchPhotos({ limit: 10, offset: 10 });
    expect(page.hits).toHaveLength(10);
    expect(page.hits[0]).toEqual(all.hits[10]);
    const ferie = await b.searchPhotos({ text: "ferie" });
    expect(ferie.hits.length).toBeGreaterThan(0);
    expect(ferie.hits.every((h) => h.folder.endsWith("Ferie"))).toBe(true);
  });

  it("filtrerer på type og kamera, og feil type avvises som kode", async () => {
    const b = mock();
    const shots = await b.searchPhotos({ kind: "screenshot", limit: 200 });
    expect(shots.hits.length).toBeGreaterThan(0);
    expect(shots.hits.every((h) => h.kinds.includes("screenshot") && h.camera === false)).toBe(true);
    await expect(b.searchPhotos({ kind: "nope" as never })).rejects.toMatchObject({ code: "bad_request" });
    await expect(b.searchPhotos({ sort: "nope" as never })).rejects.toMatchObject({ code: "bad_request" });
  });

  it("tar ikke med bilder som er flyttet til «Nylig slettet», og kan hentes tilbake", async () => {
    const b = mock();
    const first = (await b.searchPhotos({ kind: "blurry" })).hits[0];
    const card = (await b.listCards("blurry", 200)).cards.find((c) => c.asset === first.asset)!;
    await b.decide([card.id], "trash");
    const after = await b.searchPhotos({ kind: "blurry", limit: 200 });
    expect(after.hits.some((h) => h.asset === first.asset)).toBe(false);
    await b.undo();
    const back = await b.searchPhotos({ kind: "blurry", limit: 200 });
    expect(back.hits.some((h) => h.asset === first.asset)).toBe(true);
  });

  it("uten valgt mappe er svaret no_library", async () => {
    await expect(new MockBridge({ library: null }).searchPhotos({})).rejects.toMatchObject({ code: "no_library" });
  });
});
