// Forsidebilder til kategorikort (Hjem og Gjennomgang-oversikten): opptil `max` bilde-id-er per forslagstype, fra én side kort.
// Ett bilde per gruppe først (så kollasjen viser ulike motiver), deretter resten. Feil gir tom liste: kortet viser da bare tall.
import type { CoreBridge } from "../bridge/core-bridge";
import type { KindCode, KindSummary } from "../bridge/types";

export type Covers = Partial<Record<KindCode, number[]>>;

/** Velger `max` bilder: første bilde i hver gruppe, så øvrige. Ren, testbar. */
export function pickCovers(cards: readonly { asset: number; group: number | null }[], max: number): number[] {
  const seen = new Set<number>();
  const first: number[] = [];
  const rest: number[] = [];
  for (const c of cards) {
    if (c.group == null || !seen.has(c.group)) { if (c.group != null) seen.add(c.group); first.push(c.asset); } else rest.push(c.asset);
  }
  return [...first, ...rest].slice(0, max);
}

/** Nøkkel som endres når antall eller størrelse per kategori endres (da hentes forsidebildene på nytt). */
export const coverKey = (perKind: readonly KindSummary[]): string => perKind.map((k) => `${k.kind}:${k.count}:${k.bytes}`).join("|");

export async function loadCovers(b: CoreBridge, perKind: readonly KindSummary[], max = 4): Promise<Covers> {
  const out: Covers = {};
  await Promise.all(perKind.filter((k) => k.count > 0).map(async (k) => {
    try { out[k.kind] = pickCovers((await b.listCards(k.kind, 12, null)).cards, max); } catch { out[k.kind] = []; }
  }));
  return out;
}
