import { describe, expect, it } from "vitest";
import { diffPixels, gridFor, sharpnessGrid, type Pixels } from "./explainVisual";

function img(w: number, h: number, f: (x: number, y: number) => number): Pixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = f(x, y), i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  return { data, width: w, height: h };
}

describe("skarphet per rute", () => {
  it("skarp halvdel gir nivå i høyre, jevn halvdel gir 0 til venstre", () => {
    // venstre: glatt gradient (lav Laplace), høyre: sjakkmønster (høy)
    const p = img(64, 32, (x, y) => (x < 32 ? 100 + x : (x + y) % 2 === 0 ? 20 : 235));
    const g = sharpnessGrid(p, 4, 2);
    expect(g.level[0]).toBeLessThan(0.05);
    expect(g.level[3]).toBeGreaterThan(0.9);
    expect(g.sharpCount).toBe(4); // de fire rutene i høyre halvdel
  });
  it("helt jevnt bilde har ingen skarpe ruter (ingen oppskalert støy)", () => {
    const g = sharpnessGrid(img(40, 40, () => 128), 4, 4);
    expect(g.sharpCount).toBe(0);
    expect(g.level.every((l) => l === 0)).toBe(true);
  });
  it("for lite bilde gir tomt resultat uten feil", () => {
    expect(sharpnessGrid(img(2, 2, () => 0), 3, 3).sharpCount).toBe(0);
  });
  it("rutenettet følger sideforholdet", () => {
    expect(gridFor(256, 192)).toEqual({ cols: 8, rows: 6 });
    expect(gridFor(192, 256)).toEqual({ cols: 6, rows: 8 });
  });
});

describe("differanse", () => {
  it("like bilder gir 0, ulike gir andel og lyse piksler", () => {
    const a = img(10, 10, () => 100);
    const same = diffPixels(a, img(10, 10, () => 100));
    expect(same.changed).toBe(0);
    const b = img(10, 10, (x) => (x < 5 ? 100 : 200));
    const d = diffPixels(a, b);
    expect(d.changed).toBeCloseTo(0.5, 5);
    expect(d.rgba[0]).toBe(0);
    expect(d.rgba[(0 * 10 + 9) * 4]).toBe(255);
  });
  it("støy under terskelen teller ikke", () => {
    expect(diffPixels(img(8, 8, () => 100), img(8, 8, () => 108)).changed).toBe(0);
  });
  it("ulik størrelse avvises", () => {
    expect(() => diffPixels(img(4, 4, () => 0), img(5, 4, () => 0))).toThrow();
  });
});
