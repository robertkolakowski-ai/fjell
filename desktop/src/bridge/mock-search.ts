// Lokalt søk for MockBridge: samme semantikk som `store/search.rs` i kjernen (docs/v1/SOK.md). Ren funksjon over en liste
// med bilder, så konformitetstesten kan mate den med samme bibliotek som Rust-testen (`conformance_search.json`).
import { SEARCH_DEFAULT_LIMIT, SEARCH_MAX_LIMIT, SEARCH_TOTAL_CAP, type SearchHit, type SearchKindCode, type SearchPage, type SearchQuery, type SearchSortCode } from "./types-search";

export interface SearchAsset {
  asset: number;
  /** Full sti (filnavn og mappe hentes herfra). */
  path: string;
  takenAt: number;
  width: number;
  height: number;
  bytes: number;
  camera: boolean | null;
  kinds: SearchKindCode[];
  /** Valgfri beskrivelse fra skyanalysen (kun når brukeren har slått den på). Søkes på lik linje med stien. */
  caption?: string;
}

/** `2024` eller `2024-07` som [fra, til] i Unix-sekunder (UTC, til inklusiv). Ellers null. */
export function periodOf(tok: string): [number, number] | null {
  let m = /^(\d{4})$/.exec(tok);
  if (m) {
    const y = Number(m[1]);
    if (y < 1900 || y > 2200) return null;
    return [Date.UTC(y, 0, 1) / 1000, Date.UTC(y + 1, 0, 1) / 1000 - 1];
  }
  m = /^(\d{4})-(\d{2})$/.exec(tok);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (y < 1900 || y > 2200 || mo < 1 || mo > 12) return null;
    return [Date.UTC(y, mo - 1, 1) / 1000, Date.UTC(y, mo, 1) / 1000 - 1];
  }
  return null;
}

export function splitPath(src: string): { folder: string; name: string } {
  const i = Math.max(src.lastIndexOf("/"), src.lastIndexOf("\\"));
  return i < 0 ? { folder: "", name: src } : { folder: src.slice(0, i), name: src.slice(i + 1) };
}

/** Rekkefølgene i kjernen (`SearchSort`): like verdier skilles på id i samme retning. */
const BY: Record<SearchSortCode, (a: SearchAsset, b: SearchAsset) => number> = {
  newest: (a, b) => b.takenAt - a.takenAt || b.asset - a.asset,
  oldest: (a, b) => a.takenAt - b.takenAt || a.asset - b.asset,
  largest: (a, b) => b.bytes - a.bytes || b.asset - a.asset,
};

/** Nyest først når ikke annet er valgt, `offset`/`limit` som i kjernen. */
export function searchAssets(assets: readonly SearchAsset[], q: SearchQuery): SearchPage {
  const limit = Math.min(q.limit && q.limit > 0 ? q.limit : SEARCH_DEFAULT_LIMIT, SEARCH_MAX_LIMIT);
  const offset = Math.max(0, q.offset ?? 0);
  let from = q.from ?? null;
  let to = q.to ?? null;
  const words: string[] = [];
  for (const tok of (q.text ?? "").split(/\s+/).filter(Boolean)) {
    const p = periodOf(tok);
    if (p) {
      from = from === null ? p[0] : Math.max(from, p[0]);
      to = to === null ? p[1] : Math.min(to, p[1]);
    } else {
      words.push(tok.toLowerCase());
    }
  }
  const hits = assets
    .filter((a) => {
      const low = `${a.path} ${a.caption ?? ""}`.toLowerCase();
      if (!words.every((w) => low.includes(w))) return false;
      if (from !== null && a.takenAt < from) return false;
      if (to !== null && a.takenAt > to) return false;
      if (q.camera !== undefined && a.camera !== q.camera) return false;
      if (q.kind !== undefined && !a.kinds.includes(q.kind)) return false;
      return true;
    })
    .sort(BY[q.sort ?? "newest"]);
  const toHit = (a: SearchAsset): SearchHit => ({
    asset: a.asset, ...splitPath(a.path), takenAt: a.takenAt, width: a.width, height: a.height, bytes: a.bytes, camera: a.camera,
    kinds: [...a.kinds].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y)),
  });
  return {
    total: Math.min(hits.length, SEARCH_TOTAL_CAP),
    totalCapped: hits.length > SEARCH_TOTAL_CAP,
    hits: hits.slice(offset, offset + limit).map(toHit),
  };
}

/** Samme rekkefølge som kolonnene i kjernen (duplikat, uskarp, skjermbilde, serie). */
const ORDER: readonly SearchKindCode[] = ["duplicate", "blurry", "screenshot", "series"];
