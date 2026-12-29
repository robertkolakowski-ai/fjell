import { describe, expect, it } from "vitest";
import { MockBridge } from "../bridge/mock-bridge";
import type { CoreBridge } from "../bridge/core-bridge";
import { dayToSeconds, emptyForm, initialSearch, isEmptyForm, reviewRoute, SearchSession, toQuery, type SearchState } from "./searchFlow";

describe("searchFlow: skjema til spørring", () => {
  it("tomt skjema gir tom spørring, og felt trimmes og oversettes", () => {
    expect(toQuery(emptyForm)).toEqual({});
    expect(isEmptyForm(emptyForm)).toBe(true);
    // Rekkefølgen sendes når den er valgt, men er ikke et filter: «Nullstill» skal ikke bli aktiv av den.
    expect(toQuery({ ...emptyForm, sort: "largest" })).toEqual({ sort: "largest" });
    expect(isEmptyForm({ ...emptyForm, sort: "oldest" })).toBe(true);
    const f = { text: "  ferie  ", kind: "blurry" as const, camera: "no" as const, from: "2024-07-01", to: "2024-07-31", sort: "newest" as const };
    expect(toQuery(f, 60)).toEqual({ text: "ferie", kind: "blurry", camera: false, from: Date.UTC(2024, 6, 1) / 1000, to: Date.UTC(2024, 6, 31) / 1000 + 86_399, offset: 60 });
    expect(isEmptyForm(f)).toBe(false);
  });
  it("ugyldige datoer ignoreres", () => {
    expect(dayToSeconds("", false)).toBeUndefined();
    expect(dayToSeconds("31.12.2024", false)).toBeUndefined();
    expect(dayToSeconds("2024-07-01", false)).toBe(1_719_792_000);
    expect(dayToSeconds("2024-07-01", true)).toBe(1_719_792_000 + 86_399);
  });
});

describe("SearchSession", () => {
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("søker, viser treff og henter flere", async () => {
    const states: SearchState[] = [];
    const s = new SearchSession(new MockBridge({ now: () => Date.UTC(2026, 10, 14) }), (x) => states.push(x));
    await s.run();
    const first = states.at(-1)!;
    expect(first.phase).toBe("ready");
    expect(first.hits.length).toBe(first.total);
    expect(first.more).toBe(false);
  });

  it("siste svar vinner når et gammelt svar kommer sent", async () => {
    const mock = new MockBridge({ now: () => Date.UTC(2026, 10, 14) });
    const slow = Object.create(mock) as CoreBridge;
    let n = 0;
    slow.searchPhotos = async (q) => {
      const mine = ++n;
      if (mine === 1) await new Promise((r) => setTimeout(r, 30));
      return mock.searchPhotos(q);
    };
    const states: SearchState[] = [];
    const s = new SearchSession(slow, (x) => states.push(x));
    s.update({ ...emptyForm, text: "ferie" }, true);
    s.update({ ...emptyForm, text: "familie" }, true);
    await new Promise((r) => setTimeout(r, 80));
    const last = states.at(-1)!;
    expect(last.phase).toBe("ready");
    expect(last.hits.length).toBeGreaterThan(0);
    expect(last.hits.every((h) => h.folder.endsWith("Familie"))).toBe(true);
  });

  it("uten mappe gir no_library, og feil gir error med mulighet til å prøve igjen", async () => {
    let st: SearchState = initialSearch;
    const s1 = new SearchSession(new MockBridge({ library: null }), (x) => (st = x));
    await s1.run();
    expect(st.phase).toBe("no_library");
    const broken = Object.create(new MockBridge()) as CoreBridge;
    broken.searchPhotos = () => Promise.reject({ code: "core_error" });
    const s2 = new SearchSession(broken, (x) => (st = x));
    await s2.run();
    await settle();
    expect(st.phase).toBe("error");
  });
});

describe("reviewRoute: fra treff til Gjennomgang", () => {
  const page = (cards: object[], next: number | null = null) => ({ cards, next });
  const bridge = (by: Record<string, ReturnType<typeof page>[]>) => {
    const calls: string[] = [];
    const b = { listCards: async (kind: string, _n: number, cursor: number | null) => { calls.push(kind); return by[kind]?.[cursor ?? 0] ?? page([]); } } as unknown as CoreBridge;
    return { b, calls };
  };
  it("duplikat går til gruppen, også for bildet som beholdes og på side to", async () => {
    const { b } = bridge({ exact_dup: [page([{ asset: 1, keeper: 9, group: 4 }], 1), page([{ asset: 2, keeper: 8, group: 5 }])] });
    expect(await reviewRoute(b, { asset: 1, kinds: ["duplicate"] })).toEqual({ name: "group", id: 4 });
    expect(await reviewRoute(b, { asset: 8, kinds: ["duplicate"] })).toEqual({ name: "group", id: 5 });
  });
  it("like bilder, serier, uskarpe og skjermbilder går til riktig sted", async () => {
    const { b } = bridge({
      visual_dup: [page([{ asset: 1, keeper: 2, group: 7 }])], series: [page([{ asset: 3, keeper: 4, group: 11 }])],
      blurry: [page([{ asset: 5, keeper: null, group: null }])], screenshot: [page([{ asset: 6, keeper: null, group: null }])],
    });
    expect(await reviewRoute(b, { asset: 1, kinds: ["duplicate"] })).toEqual({ name: "group", id: 7 });
    expect(await reviewRoute(b, { asset: 3, kinds: ["series"] })).toEqual({ name: "series", id: 11 });
    expect(await reviewRoute(b, { asset: 5, kinds: ["blurry"] })).toEqual({ name: "review", kind: "blurry" });
    expect(await reviewRoute(b, { asset: 6, kinds: ["screenshot"] })).toEqual({ name: "review", kind: "screenshot" });
  });
  it("behandlet duplikat faller videre til neste type, og uten åpne forslag gir null", async () => {
    const { b, calls } = bridge({ blurry: [page([{ asset: 1, keeper: null, group: null }])] });
    expect(await reviewRoute(b, { asset: 1, kinds: ["blurry", "duplicate"] })).toEqual({ name: "review", kind: "blurry" });
    expect(calls).toEqual(["exact_dup", "visual_dup", "blurry"]);
    expect(await reviewRoute(b, { asset: 2, kinds: ["duplicate"] })).toBeNull();
  });
});
