// Lokalt søk (docs/v1/SOK.md): skjemaet, oversettelse til spørring og en liten sesjon som kaller bridge.
// Søket skjer i kjernen mot indeksen; ingenting sendes ut. Siste svar vinner (gamle svar forkastes).
import type { CoreBridge } from "../bridge/core-bridge";
import type { BridgeError, KindCode } from "../bridge/types";
import { SEARCH_KIND_CODES, type SearchHit, type SearchKindCode, type SearchQuery, type SearchSortCode } from "../bridge/types-search";
import { debounce } from "../lib/debounce";
import type { Route } from "../router";

export interface SearchForm {
  text: string;
  kind: SearchKindCode | "";
  camera: "" | "yes" | "no";
  /** `YYYY-MM-DD` fra `<input type="date">`, eller tom. */
  from: string;
  to: string;
  /** Rekkefølgen er ikke et filter: den overlever «Nullstill» og teller ikke i `isEmptyForm`. */
  sort: SearchSortCode;
}

export const emptyForm: SearchForm = { text: "", kind: "", camera: "", from: "", to: "", sort: "newest" };

export const isEmptyForm = (f: SearchForm): boolean => f.text.trim() === "" && f.kind === "" && f.camera === "" && f.from === "" && f.to === "";

/** Dato fra datofelt som Unix-sekunder (UTC). `endOfDay` gir siste sekund på dagen. Ugyldig dato gir `undefined`. */
export function dayToSeconds(day: string, endOfDay: boolean): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return undefined;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(ms)) return undefined;
  return ms / 1000 + (endOfDay ? 86_399 : 0);
}

export function toQuery(f: SearchForm, offset = 0): SearchQuery {
  const q: SearchQuery = {};
  const text = f.text.trim();
  if (text) q.text = text;
  if ((SEARCH_KIND_CODES as readonly string[]).includes(f.kind)) q.kind = f.kind as SearchKindCode;
  if (f.camera) q.camera = f.camera === "yes";
  const from = dayToSeconds(f.from, false);
  const to = dayToSeconds(f.to, true);
  if (from !== undefined) q.from = from;
  if (to !== undefined) q.to = to;
  if (f.sort !== "newest") q.sort = f.sort;
  if (offset > 0) q.offset = offset;
  return q;
}

export type SearchPhase = "loading" | "ready" | "error" | "no_library";

export interface SearchState {
  phase: SearchPhase;
  hits: SearchHit[];
  total: number;
  capped: boolean;
  /** Det er flere treff å hente (og taket er ikke nådd). */
  more: boolean;
  loadingMore: boolean;
}

export const initialSearch: SearchState = { phase: "loading", hits: [], total: 0, capped: false, more: false, loadingMore: false };

const TYPING_MS = 180;

export class SearchSession {
  private seq = 0;
  private form: SearchForm = emptyForm;
  private state: SearchState = initialSearch;
  private readonly later = debounce(() => void this.run(), TYPING_MS);

  constructor(private readonly bridge: CoreBridge, private readonly onState: (s: SearchState) => void) {}

  private set(s: SearchState): void {
    this.state = s;
    this.onState(s);
  }

  /** Nytt skjema. `immediate` for valg (ikke tasting): søker straks. */
  update(form: SearchForm, immediate: boolean): void {
    this.form = form;
    if (immediate) {
      this.later.cancel();
      void this.run();
    } else {
      this.later();
    }
  }

  async run(): Promise<void> {
    const mine = ++this.seq;
    this.set({ ...this.state, phase: "loading", loadingMore: false });
    try {
      const page = await this.bridge.searchPhotos(toQuery(this.form));
      if (mine !== this.seq) return;
      this.set({ phase: "ready", hits: page.hits, total: page.total, capped: page.totalCapped, more: page.hits.length < page.total, loadingMore: false });
    } catch (e) {
      if (mine !== this.seq) return;
      this.set({ ...initialSearch, phase: (e as BridgeError)?.code === "no_library" ? "no_library" : "error" });
    }
  }

  async loadMore(): Promise<void> {
    if (this.state.phase !== "ready" || !this.state.more || this.state.loadingMore) return;
    const mine = ++this.seq;
    const before = this.state;
    this.set({ ...before, loadingMore: true });
    try {
      const page = await this.bridge.searchPhotos(toQuery(this.form, before.hits.length));
      if (mine !== this.seq) return;
      const hits = [...before.hits, ...page.hits];
      this.set({ phase: "ready", hits, total: page.total, capped: page.totalCapped, more: page.hits.length > 0 && hits.length < page.total, loadingMore: false });
    } catch {
      if (mine !== this.seq) return;
      this.set({ ...before, phase: "error", loadingMore: false });
    }
  }

  dispose(): void {
    this.later.cancel();
    this.seq++;
  }
}

const CARD_KINDS = { duplicate: ["exact_dup", "visual_dup"], series: ["series"], blurry: ["blurry"], screenshot: ["screenshot"] } as const satisfies Record<SearchKindCode, readonly KindCode[]>;

/** Hvor i Gjennomgang et treff hører hjemme: gruppen eller serien når det finnes en, ellers kategorien. Slår opp i åpne forslag
 *  (bildet kan også være det som beholdes). null = ingen åpne forslag for bildet, f.eks. fordi det allerede er behandlet. */
export async function reviewRoute(bridge: CoreBridge, hit: Pick<SearchHit, "asset" | "kinds">): Promise<Route | null> {
  for (const k of ["duplicate", "series", "blurry", "screenshot"] as const) {
    if (!hit.kinds.includes(k)) continue;
    for (const kind of CARD_KINDS[k]) {
      let cursor: number | null = null;
      do {
        const page = await bridge.listCards(kind, 200, cursor);
        const card = page.cards.find((c) => c.asset === hit.asset || c.keeper === hit.asset);
        if (card) {
          if (card.group === null || k === "blurry" || k === "screenshot") return { name: "review", kind };
          return { name: k === "series" ? "series" : "group", id: card.group };
        }
        cursor = page.next;
      } while (cursor !== null);
    }
  }
  return null;
}
