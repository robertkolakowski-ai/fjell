// Lagringskart: rent oppsett (squarified treemap) av mappene fra dashboardet. Ingen DOM, ingen effekter.
// Tallene kommer fra kjernen (`topFolders`); her regnes bare ut rektangler. Kartet foreslår ingenting og endrer ingenting.
import type { FolderStat } from "../bridge/types-v1";

export interface Rect { x: number; y: number; w: number; h: number }
export interface MapCell extends Rect {
  folder: FolderStat;
  /** Siste mappenavn i stien (kartets kortnavn). */
  name: string;
  /** 0..1: andel av mappens byte som kan ryddes. */
  share: number;
}

/** Siste del av en sti med `/` eller `\`; hele stien om den ikke har skilletegn. */
export function folderName(path: string): string {
  const parts = path.split(/[\\/]+/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

export function reclaimShare(f: FolderStat): number {
  return f.bytes > 0 ? Math.min(1, Math.max(0, f.reclaimableBytes / f.bytes)) : 0;
}

/** Verste sideforhold i en rad med gitte flater langs sidelengde `side` (Bruls m.fl.). */
function worst(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  if (s <= 0 || side <= 0) return Infinity;
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

/**
 * Squarified treemap. Mapper uten byte (0) utelates (de har ingen flate). Størst først gir stabil rekkefølge.
 * Rektanglene fyller `w` × `h` uten overlapp; summen av flatene er proporsjonal med byte.
 */
export function layoutMap(folders: FolderStat[], w: number, h: number): MapCell[] {
  const items = folders.filter((f) => f.bytes > 0).sort((a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path));
  const total = items.reduce((s, f) => s + f.bytes, 0);
  if (items.length === 0 || total <= 0 || w <= 0 || h <= 0) return [];
  const area = (f: FolderStat): number => (f.bytes / total) * w * h;
  const out: MapCell[] = [];
  let r: Rect = { x: 0, y: 0, w, h };
  let i = 0;
  const place = (f: FolderStat, rect: Rect): void => {
    out.push({ ...rect, folder: f, name: folderName(f.path), share: reclaimShare(f) });
  };
  while (i < items.length) {
    const side = Math.min(r.w, r.h);
    const row: number[] = [area(items[i])];
    let j = i + 1;
    while (j < items.length && worst([...row, area(items[j])], side) <= worst(row, side)) row.push(area(items[j++]));
    const sum = row.reduce((a, b) => a + b, 0);
    const horizontal = r.w >= r.h; // raden legges langs korteste side
    const thick = side > 0 ? sum / side : 0;
    let off = 0;
    for (let k = 0; k < row.length; k++) {
      const len = sum > 0 ? (row[k] / sum) * side : 0;
      place(items[i + k], horizontal ? { x: r.x, y: r.y + off, w: thick, h: len } : { x: r.x + off, y: r.y, w: len, h: thick });
      off += len;
    }
    r = horizontal ? { x: r.x + thick, y: r.y, w: r.w - thick, h: r.h } : { x: r.x, y: r.y + thick, w: r.w, h: r.h - thick };
    i = j;
  }
  return out;
}
