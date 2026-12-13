// Gruppevisning: ViewState + ren reduce (PLAN-UX-I18N 3.4 og 4). Keeper er et asset utenfor forslagene (kjernen
// foreslår bare det som kan flyttes), så den vises først og er aldri med i trash-kall. Beskyttede forslag flyttes aldri.
import type { CoreBridge } from "../bridge/core-bridge";
import { groupCards } from "../bridge/groups";
import type { AssetDetail } from "../bridge/types-search";
import type { BridgeError, Card, Detail, Group, ReasonCode } from "../bridge/types";
import { ZOOM_STEPS } from "./seriesState";

export type GroupPhase = "loading" | "ready" | "working" | "committed" | "error";

export interface GroupState {
  phase: GroupPhase;
  group: Group | null;
  /** Antall flyttet / batch som kan angres, satt i committed. */
  moved: number;
  batch: number | null;
  error: BridgeError | null;
  /** Kjernen ba om bekreftelse for beskyttede bilder (`protected_by_scope`); dialogen venter på svar. */
  askProtected: boolean;
}

export type GroupEvent =
  | { type: "loaded"; group: Group }
  | { type: "failed"; error: BridgeError }
  | { type: "start" }
  | { type: "keeperSet"; group: Group }
  | { type: "committed"; batch: number; moved: number }
  | { type: "actionFailed"; error: BridgeError }
  | { type: "askProtected" }
  | { type: "dismissAsk" }
  | { type: "reload" };

export const initialGroup: GroupState = { phase: "loading", group: null, moved: 0, batch: null, error: null, askProtected: false };

export function reduceGroup(s: GroupState, e: GroupEvent): GroupState {
  switch (e.type) {
    case "loaded":
      return s.phase === "loading" ? { ...s, phase: "ready", group: e.group, error: null } : s;
    case "failed":
      return s.phase === "loading" ? { ...s, phase: "error", error: e.error } : s;
    case "start":
      return s.phase === "ready" ? { ...s, phase: "working", error: null } : s;
    case "keeperSet":
      return s.phase === "working" ? { ...s, phase: "ready", group: e.group } : s;
    case "committed":
      return s.phase === "working" ? { ...s, phase: "committed", batch: e.batch, moved: e.moved } : s;
    case "actionFailed":
      return s.phase === "working" ? { ...s, phase: "ready", error: e.error } : s;
    case "askProtected":
      return s.phase === "working" ? { ...s, phase: "ready", askProtected: true, error: null } : s;
    case "dismissAsk":
      return s.askProtected ? { ...s, askProtected: false } : s;
    case "reload":
      return { ...initialGroup };
  }
}

export interface GroupItem {
  /** 1-basert posisjon, også tastenummer (1–9). */
  n: number;
  asset: number;
  /** Kort-id, null for keeper. */
  cardId: number | null;
  best: boolean;
  protected: boolean;
  /** Ukjent for keeper (kortet bærer bare forslagets bytes). */
  bytes: number | null;
  /** Begrunnelse og tall bak den (til forklaringen). Keeper er ikke et forslag og har ingen. */
  reason: ReasonCode | null;
  detail: Detail;
  confidence: number | null;
}

/** Keeper først (forhåndsmerket «Beste»), så forslagene. Tom liste hvis gruppen mangler keeper. */
export function groupItems(g: Group): GroupItem[] {
  const items: GroupItem[] = [];
  if (g.keeper !== null) items.push({ n: 1, asset: g.keeper, cardId: null, best: true, protected: false, bytes: null, reason: null, detail: { kind: "none" }, confidence: null });
  for (const c of g.cards) {
    items.push({ n: items.length + 1, asset: c.asset, cardId: c.id, best: false, protected: c.protectFlags !== 0, bytes: c.bytes, reason: c.reason, detail: c.detail, confidence: c.confidence });
  }
  return items;
}

/** Kort som «Behold dette» flytter: aldri beskyttede, aldri keeper (keeper er ikke et kort). */
export const movableCards = (g: Group): Card[] => g.cards.filter((c) => c.protectFlags === 0);

/** Det detaljpanelet viser for ett bilde: tomme felter (dato 0, oppløsning 0 × 0, tomt navn eller mappe) blir null og hoppes over. */
export interface DetailFacts { name: string | null; folder: string | null; takenAt: number | null; res: { w: number; h: number } | null }
export function detailFacts(d: AssetDetail | undefined): DetailFacts {
  if (!d) return { name: null, folder: null, takenAt: null, res: null };
  return {
    name: d.name || null,
    folder: d.folder || null,
    takenAt: d.takenAt > 0 ? d.takenAt : null,
    res: d.width > 0 && d.height > 0 ? { w: d.width, h: d.height } : null,
  };
}

/** Kort som flyttes når brukeren har merket noen som «behold» (kort-id). Aldri beskyttede, aldri keeper. */
export const movableExcept = (g: Group, kept: ReadonlySet<number>): Card[] => movableCards(g).filter((c) => !kept.has(c.id));

/** Kort brukeren har merket «behold» og som finnes i gruppen (ukjente id-er og beskyttede ignoreres: de beholdes uansett). */
export const keptMarked = (g: Group, kept: ReadonlySet<number>): Card[] => g.cards.filter((c) => c.protectFlags === 0 && kept.has(c.id));

/** Plass i rekkefølgen «Gruppe n av total» og hvor mange som er igjen etter denne. null når gruppen ikke står i listen. */
export function groupProgress(all: readonly Group[], id: number): { n: number; total: number; left: number } | null {
  const i = all.findIndex((g) => g.id === id);
  return i < 0 ? null : { n: i + 1, total: all.length, left: all.length - i - 1 };
}

/** Neste gruppe etter `id` i listen (null når det ikke finnes flere). Brukes av «Hopp over» og «Neste gruppe». */
export function nextGroupId(all: readonly Group[], id: number): number | null {
  const i = all.findIndex((g) => g.id === id);
  return i >= 0 && i + 1 < all.length ? all[i + 1].id : null;
}

/** Sum av størrelsen til kortene som flyttes. */
export const movedBytes = (cards: readonly Card[]): number => cards.reduce((sum, c) => sum + c.bytes, 0);

/** Tastenummer -> asset som skal bli ny keeper, eller null (utenfor område, eller allerede beste). */
export function keeperForKey(g: Group, key: string): number | null {
  if (!/^[1-9]$/.test(key)) return null;
  const item = groupItems(g)[Number(key) - 1];
  return item && !item.best ? item.asset : null;
}

/** Finner gruppen ved å bla duplikatkategoriene (rute #/group/:id bærer ikke kategori). null = finnes ikke (lenger). */
export async function findGroup(bridge: CoreBridge, id: number): Promise<Group | null> {
  for (const kind of ["exact_dup", "visual_dup"] as const) {
    const cards: Card[] = [];
    let cursor: number | null = null;
    do {
      const page = await bridge.listCards(kind, 200, cursor);
      cards.push(...page.cards);
      cursor = page.next;
    } while (cursor !== null);
    const g = groupCards(cards).find((x) => x.id === id);
    if (g) return g;
  }
  return null;
}

/** Alle grupper i duplikatkategoriene (til gruppelisten i gruppevisningen). */
export async function listGroups(bridge: CoreBridge): Promise<Group[]> {
  const out: Group[] = [];
  for (const kind of ["exact_dup", "visual_dup"] as const) {
    const cards: Card[] = [];
    let cursor: number | null = null;
    do {
      const page = await bridge.listCards(kind, 200, cursor);
      cards.push(...page.cards);
      cursor = page.next;
    } while (cursor !== null);
    out.push(...groupCards(cards));
  }
  return out;
}

/** Hva vi vet om ett bildes filstørrelse i forhold til de andre (bare det kjernen leverer: kortets `bytes`; keeper har ingen størrelse). */
export type SizeNote = { kind: "unknown" } | { kind: "same" } | { kind: "largest" } | { kind: "smaller"; delta: number };

export interface SizeReport {
  /** Per asset. */
  notes: ReadonlyMap<number, SizeNote>;
  /** Alle kjente størrelser er like (ingen avvik å utheve). */
  allSame: boolean;
}

/** Avvik i filstørrelse: sammenlignes med største kjente størrelse i gruppen. Ingen avvik når alle kjente er like (eksakte kopier). */
export function sizeReport(items: readonly GroupItem[]): SizeReport {
  const known = items.filter((i) => i.bytes !== null);
  const max = known.reduce((m, i) => Math.max(m, i.bytes as number), 0);
  const allSame = known.length > 0 && known.every((i) => i.bytes === max);
  const notes = new Map<number, SizeNote>();
  for (const i of items) {
    if (i.bytes === null) notes.set(i.asset, { kind: "unknown" });
    else if (allSame) notes.set(i.asset, { kind: "same" });
    else if (i.bytes === max) notes.set(i.asset, { kind: "largest" });
    else notes.set(i.asset, { kind: "smaller", delta: max - i.bytes });
  }
  return { notes, allSame };
}

/** Bildene i miniatyrstabelen i filmstripen: keeper først, så forslagene; høyst `max`. */
export const stackAssets = (g: Group, max = 3): number[] =>
  [...(g.keeper !== null ? [g.keeper] : []), ...g.cards.map((c) => c.asset)].slice(0, max);

/** Felles zoom/panorering: pan er 0–1 per akse (0,5 = midten) og gjelder alle bildene. */
export const clampPan = (v: number): number => Math.min(1, Math.max(0, v));
export type PanDir = "left" | "right" | "up" | "down";
export const PAN_STEP = 0.15;
export function panBy(p: { x: number; y: number }, dir: PanDir, step = PAN_STEP): { x: number; y: number } {
  switch (dir) {
    case "left": return { x: clampPan(p.x - step), y: p.y };
    case "right": return { x: clampPan(p.x + step), y: p.y };
    case "up": return { x: p.x, y: clampPan(p.y - step) };
    case "down": return { x: p.x, y: clampPan(p.y + step) };
  }
}
/** Pil -> panorering (bare brukt når bildene er zoomet inn). */
export const panKey = (key: string): PanDir | null =>
  key === "ArrowLeft" ? "left" : key === "ArrowRight" ? "right" : key === "ArrowUp" ? "up" : key === "ArrowDown" ? "down" : null;

/** Neste zoomtrinn (samme trinn som serie-sammenligning). */
export function stepZoom(z: number, e: "zoomIn" | "zoomOut" | "zoomReset"): number {
  if (e === "zoomReset") return 1;
  const i = ZOOM_STEPS.findIndex((s) => s >= z - 1e-9);
  const cur = i < 0 ? ZOOM_STEPS.length - 1 : i;
  return ZOOM_STEPS[e === "zoomIn" ? Math.min(ZOOM_STEPS.length - 1, cur + 1) : Math.max(0, cur - 1)];
}
