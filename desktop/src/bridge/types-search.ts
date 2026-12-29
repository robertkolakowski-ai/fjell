// Typer for lokalt søk på metadata (docs/v1/SOK.md). Speiler fjell-shell::dto_v1 (`SearchQueryDto`, `SearchPageDto`).
// Søket skjer i kjernen mot indeksen; ingenting sendes ut av maskinen. Navn og stier vises bare lokalt.

export type SearchKindCode = "duplicate" | "blurry" | "screenshot" | "series";
export const SEARCH_KIND_CODES: readonly SearchKindCode[] = ["duplicate", "blurry", "screenshot", "series"];

/** Rekkefølge på treffene. Standard er nyest først. */
export type SearchSortCode = "newest" | "oldest" | "largest";
export const SEARCH_SORT_CODES: readonly SearchSortCode[] = ["newest", "oldest", "largest"];

/** Alle felt er valgfrie og kombineres med OG. Tider i Unix-sekunder (UTC). */
export interface SearchQuery {
  /** Ord adskilt med mellomrom (filnavn eller mappe). `2024` og `2024-07` leses som periode. */
  text?: string;
  kind?: SearchKindCode;
  from?: number;
  to?: number;
  /** `true`: har kamera-EXIF. `false`: har ikke. Ukjent treffer ingen av dem. */
  camera?: boolean;
  sort?: SearchSortCode;
  limit?: number;
  offset?: number;
}

export interface SearchHit {
  asset: number;
  name: string;
  folder: string;
  takenAt: number;
  width: number;
  height: number;
  bytes: number;
  camera: boolean | null;
  kinds: SearchKindCode[];
}

/** Detaljer om ett bilde til gruppevisningen (Rydd fase C). Speiler fjell-shell::dto_v1 (`AssetDetailDto`). Navn og mappe vises bare lokalt. */
export interface AssetDetail {
  asset: number;
  name: string;
  folder: string;
  /** Unix-sekunder: tatt-tidspunkt, ellers filens dato. */
  takenAt: number;
  width: number;
  height: number;
  bytes: number;
}

/** Største antall bilder `getAssetDetails` svarer for i ett kall. */
export const ASSET_DETAILS_MAX = 50;

export interface SearchPage {
  /** Antall treff, opptil `SEARCH_TOTAL_CAP`. */
  total: number;
  totalCapped: boolean;
  hits: SearchHit[];
}

export const SEARCH_DEFAULT_LIMIT = 60;
export const SEARCH_MAX_LIMIT = 200;
export const SEARCH_TOTAL_CAP = 5000;
