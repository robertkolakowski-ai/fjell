import { describe, expect, it } from "vitest";
import type { FolderStat } from "../bridge/types-v1";
import { folderName, layoutMap, reclaimShare } from "./storageMap";

const f = (path: string, bytes: number, rec = 0): FolderStat => ({ path, count: 1, bytes, reclaimableCount: rec > 0 ? 1 : 0, reclaimableBytes: rec });

describe("lagringskart", () => {
  it("navn fra begge skilletegn", () => {
    expect(folderName("C:\\Bilder\\Ferie")).toBe("Ferie");
    expect(folderName("/home/ola/Bilder/")).toBe("Bilder");
    expect(folderName("rot")).toBe("rot");
  });
  it("flatene er proporsjonale med byte og fyller kartet uten overlapp", () => {
    const cells = layoutMap([f("a/A", 500), f("a/B", 300), f("a/C", 150), f("a/D", 50)], 400, 200);
    expect(cells).toHaveLength(4);
    const sum = cells.reduce((s, c) => s + c.w * c.h, 0);
    expect(sum).toBeCloseTo(400 * 200, 3);
    for (const c of cells) {
      expect(c.w * c.h).toBeCloseTo((c.folder.bytes / 1000) * 400 * 200, 3);
      expect(c.x).toBeGreaterThanOrEqual(-1e-9);
      expect(c.x + c.w).toBeLessThanOrEqual(400 + 1e-9);
      expect(c.y + c.h).toBeLessThanOrEqual(200 + 1e-9);
    }
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i], b = cells[j];
      const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6;
      expect(overlap).toBe(false);
    }
  });
  it("tomt, null byte og ugyldig størrelse gir ingen celler", () => {
    expect(layoutMap([], 100, 100)).toEqual([]);
    expect(layoutMap([f("a/A", 0)], 100, 100)).toEqual([]);
    expect(layoutMap([f("a/A", 10)], 0, 100)).toEqual([]);
  });
  it("andel som kan ryddes holdes mellom 0 og 1", () => {
    expect(reclaimShare(f("a/A", 100, 25))).toBe(0.25);
    expect(reclaimShare(f("a/A", 100, 900))).toBe(1);
    expect(reclaimShare(f("a/A", 0, 5))).toBe(0);
  });
});
