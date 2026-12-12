// «Vis hvorfor»: ren bildematte til forklaringsvisningene (ingen DOM, ingen I/O). Regnes lokalt på miniatyrer som allerede
// er lastet, på brukerens maskin, og bare når brukeren åpner overlegget (aldri per kort).
// - Skarphet: varians av Laplace-filteret per rute. Høy varians = mange skarpe kanter. Brukes bare til å vise HVOR
//   i bildet det er skarpt; appen dømmer ikke bildet av dette.
// - Differanse: absolutt forskjell i lysstyrke per piksel mellom to bilder (samme størrelse).

/** Minimalt bildeformat (kompatibelt med `ImageData`): RGBA, rad for rad. */
export interface Pixels { data: ArrayLike<number>; width: number; height: number }

/** Lysstyrke 0..255 (Rec. 601) per piksel. */
export function toGray(p: Pixels): Float32Array {
  const n = p.width * p.height;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = 0.299 * p.data[i * 4] + 0.587 * p.data[i * 4 + 1] + 0.114 * p.data[i * 4 + 2];
  return g;
}

export interface SharpGrid {
  cols: number;
  rows: number;
  /** Laplace-varians per rute, rad for rad (>= 0). */
  variance: number[];
  /** Variansen skalert til 0..1 mot den skarpeste ruten (kvadratrot, så svake kanter også synes). */
  level: number[];
  /** Antall ruter over terskelen (`SHARP_LEVEL`). */
  sharpCount: number;
}

/** Rute regnes som skarp når nivået er minst dette. */
export const SHARP_LEVEL = 0.35;
/** Under dette er hele bildet så jevnt at ingen rute kalles skarp (unngår å skalere støy opp til «skarpt»). */
const MIN_VARIANCE = 4;

/** Rutenett som følger bildets sideforhold: ca. `base` ruter langs korteste side, minst 3 og høyst 16 langs lengste. */
export function gridFor(width: number, height: number, base = 6): { cols: number; rows: number } {
  const aspect = width / Math.max(1, height);
  const cols = Math.min(16, Math.max(3, Math.round(aspect >= 1 ? base * aspect : base)));
  const rows = Math.min(16, Math.max(3, Math.round(aspect >= 1 ? base : base / aspect)));
  return { cols, rows };
}

/** Varians av 4-nabo-Laplace (0 1 0 / 1 -4 1 / 0 1 0) over indre piksler i hver rute. */
export function sharpnessGrid(p: Pixels, cols: number, rows: number): SharpGrid {
  const { width: w, height: h } = p;
  const variance = new Array<number>(cols * rows).fill(0);
  if (w >= 3 && h >= 3 && cols > 0 && rows > 0) {
    const g = toGray(p);
    const sum = new Float64Array(cols * rows);
    const sum2 = new Float64Array(cols * rows);
    const cnt = new Uint32Array(cols * rows);
    for (let y = 1; y < h - 1; y++) {
      const cy = Math.min(rows - 1, Math.floor((y * rows) / h));
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const l = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i];
        const c = cy * cols + Math.min(cols - 1, Math.floor((x * cols) / w));
        sum[c] += l; sum2[c] += l * l; cnt[c]++;
      }
    }
    for (let c = 0; c < variance.length; c++) {
      if (cnt[c] > 0) {
        const m = sum[c] / cnt[c];
        variance[c] = Math.max(0, sum2[c] / cnt[c] - m * m);
      }
    }
  }
  const max = Math.max(0, ...variance);
  const level = variance.map((v) => (max >= MIN_VARIANCE ? Math.sqrt(v / max) : 0));
  return { cols, rows, variance, level, sharpCount: level.filter((l) => l >= SHARP_LEVEL).length };
}

export interface DiffResult {
  /** RGBA, samme størrelse som inndata: mørk der bildene er like, lys der de er ulike. */
  rgba: Uint8ClampedArray;
  /** Andel piksler som skiller seg tydelig (0..1). */
  changed: number;
}

/** Piksler med forskjell under dette (av 255) regnes som like (JPEG-støy). */
export const DIFF_NOISE = 12;

/** Differanse av to bilder med lik størrelse. Forskjellen forsterkes ×4 så små avvik synes. */
export function diffPixels(a: Pixels, b: Pixels): DiffResult {
  if (a.width !== b.width || a.height !== b.height) throw new Error("diff: ulik størrelse");
  const n = a.width * a.height;
  const ga = toGray(a);
  const gb = toGray(b);
  const rgba = new Uint8ClampedArray(n * 4);
  let changed = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(ga[i] - gb[i]);
    if (d > DIFF_NOISE) changed++;
    const v = Math.min(255, d * 4);
    rgba[i * 4] = v; rgba[i * 4 + 1] = v; rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255;
  }
  return { rgba, changed: n > 0 ? changed / n : 0 };
}
