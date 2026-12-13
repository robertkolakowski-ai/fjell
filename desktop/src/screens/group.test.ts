import { describe, expect, it } from "vitest";
import { groupCards } from "../bridge/groups";
import { MockBridge } from "../bridge/mock-bridge";
import type { Card, Group } from "../bridge/types";
import { clampPan, detailFacts, findGroup, groupItems, groupProgress, initialGroup, keeperForKey, keptMarked, movableCards, movableExcept, movedBytes, nextGroupId, panBy, panKey, reduceGroup, sizeReport, stackAssets, stepZoom } from "./groupState";

const mk = (id: number, over: Partial<Card> = {}): Card => ({
  id, kind: "exact_dup", asset: id, group: 1, keeper: 900, reason: "ExactCopy", detail: { kind: "none" }, confidence: 1, bytes: 10, protectFlags: 0, ...over,
});
const grp = (cards: Card[]): Group => groupCards(cards)[0];

describe("gruppe: rene funksjoner", () => {
  it("keeper først, forhåndsmerket Beste, deretter forslag", () => {
    const items = groupItems(grp([mk(1), mk(2)]));
    expect(items.map((i) => [i.n, i.asset, i.best])).toEqual([[1, 900, true], [2, 1, false], [3, 2, false]]);
  });
  it("beskyttede flyttes aldri, keeper er aldri et kort", () => {
    const g = grp([mk(1), mk(2, { protectFlags: 2 })]);
    expect(movableCards(g).map((c) => c.id)).toEqual([1]);
    expect(movableCards(g).some((c) => c.asset === g.keeper)).toBe(false);
  });
  it("tast 1–9: nåværende beste og utenfor område gir null", () => {
    const g = grp([mk(1), mk(2)]);
    expect(keeperForKey(g, "1")).toBeNull();
    expect(keeperForKey(g, "3")).toBe(2);
    expect(keeperForKey(g, "9")).toBeNull();
    expect(keeperForKey(g, "0")).toBeNull();
    expect(keeperForKey(g, "a")).toBeNull();
  });
  it("reduce: handling kun fra ready", () => {
    const g = grp([mk(1)]);
    const r = reduceGroup(initialGroup, { type: "loaded", group: g });
    expect(reduceGroup(initialGroup, { type: "start" })).toBe(initialGroup);
    const w = reduceGroup(r, { type: "start" });
    expect(w.phase).toBe("working");
    expect(reduceGroup(w, { type: "actionFailed", error: { code: "x", detail: "" } }).phase).toBe("ready");
    expect(reduceGroup(w, { type: "committed", batch: 1, moved: 1 })).toMatchObject({ phase: "committed", moved: 1 });
  });
});

describe("gruppe: detaljer (Rydd fase C)", () => {
  it("tomme felter hoppes over", () => {
    expect(detailFacts(undefined)).toEqual({ name: null, folder: null, takenAt: null, res: null });
    expect(detailFacts({ asset: 1, name: "", folder: "", takenAt: 0, width: 0, height: 3000, bytes: 1 })).toEqual({ name: null, folder: null, takenAt: null, res: null });
    expect(detailFacts({ asset: 1, name: "a.jpg", folder: "C:\\Bilder", takenAt: 5, width: 4000, height: 3000, bytes: 1 }))
      .toEqual({ name: "a.jpg", folder: "C:\\Bilder", takenAt: 5, res: { w: 4000, h: 3000 } });
  });
  it("MockBridge gir detaljer for kort og behold-kandidat, hopper over ukjente og avviser for mange", async () => {
    const b = new MockBridge();
    await b.startScan(false);
    const g = (await findGroup(b, 1))!;
    const ids = [g.keeper!, ...g.cards.map((c) => c.asset), 9_999_999];
    const d = await b.getAssetDetails(ids);
    expect(d.map((x) => x.asset)).toEqual(ids.slice(0, -1));
    for (const x of d) {
      expect(x.name).toMatch(/\.(jpg|png|heic)$/i);
      expect(x.folder.length).toBeGreaterThan(0);
      expect(x.width * x.height).toBeGreaterThan(0);
      expect(x.takenAt).toBeGreaterThan(0);
    }
    await expect(b.getAssetDetails(Array.from({ length: 51 }, (_, i) => i))).rejects.toMatchObject({ code: "bad_request" });
  });
});

describe("gruppe: fremdrift og merker (Rydd fase B)", () => {
  const g1 = { ...grp([mk(1)]), id: 1 } as Group;
  const g2 = { ...grp([mk(2)]), id: 2 } as Group;
  const g3 = { ...grp([mk(3)]), id: 3 } as Group;
  it("fremdrift og neste gruppe følger listen", () => {
    expect(groupProgress([g1, g2, g3], 2)).toEqual({ n: 2, total: 3, left: 1 });
    expect(groupProgress([g1, g2, g3], 3)).toEqual({ n: 3, total: 3, left: 0 });
    expect(groupProgress([g1, g2, g3], 9)).toBeNull();
    expect(nextGroupId([g1, g2, g3], 1)).toBe(2);
    expect(nextGroupId([g1, g2, g3], 3)).toBeNull();
    expect(nextGroupId([g1, g2, g3], 9)).toBeNull();
  });
  it("«behold»-merkede flyttes ikke; beskyttede og keeper aldri i flyttelisten", () => {
    const g = grp([mk(1), mk(2), mk(3, { protectFlags: 2 })]);
    expect(movableExcept(g, new Set()).map((c) => c.id)).toEqual([1, 2]);
    expect(movableExcept(g, new Set([2])).map((c) => c.id)).toEqual([1]);
    expect(movableExcept(g, new Set([1, 2, 3])).map((c) => c.id)).toEqual([]);
    expect(keptMarked(g, new Set([2, 3, 99])).map((c) => c.id)).toEqual([2]); // beskyttet og ukjent id ignoreres
  });
  it("sum av byte for kort som flyttes", () => {
    expect(movedBytes([mk(1, { bytes: 10 }), mk(2, { bytes: 32 })])).toBe(42);
    expect(movedBytes([])).toBe(0);
  });
});

describe("gruppe mot MockBridge", () => {
  it("finner gruppe, bytter keeper, flytter resten som én batch, angrer", async () => {
    const b = new MockBridge();
    await b.startScan(false);
    const g = (await findGroup(b, 1))!;
    expect(g.cards).toHaveLength(2);
    const oldKeeper = g.keeper!;
    const pick = g.cards[0];
    expect(keeperForKey(g, "2")).toBe(pick.asset);

    await b.setKeeper(1, pick.asset);
    const g2 = (await findGroup(b, 1))!;
    expect(g2.keeper).toBe(pick.asset);
    expect(g2.cards.map((c) => c.asset)).toContain(oldKeeper);
    expect(g2.cards.map((c) => c.asset)).not.toContain(pick.asset);

    const ids = movableCards(g2).map((c) => c.id);
    await b.decide(ids, "trash");
    expect(await findGroup(b, 1)).toBeNull();
    await b.undo();
    expect((await findGroup(b, 1))!.cards).toHaveLength(2);
  });
  it("set_keeper avviser fremmed asset", async () => {
    const b = new MockBridge();
    await b.startScan(false);
    await expect(b.setKeeper(1, 424242)).rejects.toMatchObject({ code: "unknown_asset" });
  });
});

describe("gruppe som lysbord: avvik, stabel, zoom og panorering", () => {
  it("avvik i filstørrelse: ingen avvik når alle kjente er like, ellers største og differanse", () => {
    const same = sizeReport(groupItems(grp([mk(1), mk(2)])));
    expect(same.allSame).toBe(true);
    expect(same.notes.get(900)).toEqual({ kind: "unknown" }); // keeper har ingen størrelse i data
    expect(same.notes.get(1)).toEqual({ kind: "same" });
    const mixed = sizeReport(groupItems(grp([mk(1, { bytes: 100 }), mk(2, { bytes: 70 })])));
    expect(mixed.allSame).toBe(false);
    expect(mixed.notes.get(1)).toEqual({ kind: "largest" });
    expect(mixed.notes.get(2)).toEqual({ kind: "smaller", delta: 30 });
  });
  it("miniatyrstabel: keeper først, høyst tre", () => {
    expect(stackAssets(grp([mk(1), mk(2), mk(3), mk(4)]))).toEqual([900, 1, 2]);
    expect(stackAssets(grp([mk(1)]), 5)).toEqual([900, 1]);
  });
  it("zoomtrinn og panorering holdes innenfor 0–1", () => {
    expect(stepZoom(1, "zoomIn")).toBe(1.5);
    expect(stepZoom(4, "zoomIn")).toBe(4);
    expect(stepZoom(1, "zoomOut")).toBe(1);
    expect(stepZoom(3, "zoomReset")).toBe(1);
    expect(clampPan(-1)).toBe(0);
    expect(clampPan(2)).toBe(1);
    expect(panBy({ x: 0.5, y: 0.5 }, "left").x).toBeCloseTo(0.35);
    expect(panBy({ x: 0.95, y: 0.5 }, "right").x).toBe(1);
    expect(panBy({ x: 0.5, y: 0.05 }, "up").y).toBe(0);
    expect(panKey("ArrowDown")).toBe("down");
    expect(panKey("a")).toBeNull();
  });
});
