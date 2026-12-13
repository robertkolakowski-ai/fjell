// TauriBridge: invoke mot kommandoene i desktop/src-tauri (fjell-shell). Grensesnittet er uendret.
import { invoke } from "@tauri-apps/api/core";
import type { CoreBridge } from "./core-bridge";
import type {
  AppSettings, AppState, CardPage, Decision, EmptyResult, KindCode, LibraryRoot, PermanentAck, RestoreResult, ThumbDto, Thumbnail, TrashedItem, UpdateCheck,
} from "./types";
import type {
  Album, Condition, Dashboard, Person, Protection, Rule, RuleDraft, RulePreview, Scope, SeriesCompare, SuggestionSettings, Thresholds,
} from "./types-v1";
import type { AssetDetail, SearchPage, SearchQuery } from "./types-search";
import type { SmartStatus } from "./types-smart";
import type {
  Backup, DiagReport, RebuildResult, IndexingSettings, IndexingStatus, IntegrityCode, RestoreReport,
} from "./types-robust";
import { ROBUST_ERROR_CODES } from "./types-robust";
import { thumbFromDto, thumbError } from "./thumbs";

export type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

// ---- Beta-kanal: oppdatering (M9). Eneste sted i frontend som berører oppdateringsplugin (se nonet.test.ts). ----
/** Det vi bruker av `Update` fra @tauri-apps/plugin-updater. */
export interface UpdateHandle {
  version: string;
  date?: string;
  body?: string;
  downloadAndInstall(onEvent: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void): Promise<void>;
}
/** Tynt lag over pluginene, byttbart i tester. Pluginene lastes dynamisk: ingenting lastes før brukeren ber om det (eller auto er på). */
export interface UpdaterApi {
  /** Kjører vi i Tauri? Utenfor (nettleser/dev) finnes ingen oppdatering. */
  available(): boolean;
  check(): Promise<UpdateHandle | null>;
  relaunch(): Promise<void>;
  getVersion(): Promise<string>;
}
export const tauriUpdater: UpdaterApi = {
  available: () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window,
  check: async () => (await import("@tauri-apps/plugin-updater")).check(),
  relaunch: async () => (await import("@tauri-apps/plugin-process")).relaunch(),
  getVersion: async () => (await import("@tauri-apps/api/app")).getVersion(),
};

/** Åpner systemets mappevalg (tauri-plugin-dialog). Plugin lastes først ved bruk. null = avbrutt. */
export type PickDirectory = (title?: string) => Promise<string | null>;

const pickDirectory: PickDirectory = async (title) => {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ directory: true, multiple: false, title });
  return typeof r === "string" ? r : null;
};

/** V1-feilkodene skallet sender som `{ code: "core_error", detail: <kode> }` (ErrorDto::from i dto.rs). Frontend slår opp meldinger på `code`. */
export const V1_ERROR_CODES: readonly string[] = [
  "empty_folder", "unknown_target", "empty_rule", "empty_name", "name_too_long",
  "invalid_condition", "rule_not_found", "unknown_person", "not_merged", "unknown_series",
];

/** Løfter en kjent V1- eller robusthetskode fra `detail` til `code`, slik mocken og feiltekstene (`error.<kode>`) forventer. Andre feil sendes uendret videre. */
export function normalizeError(e: unknown): unknown {
  const x = e as { code?: unknown; detail?: unknown } | null;
  if (x && x.code === "core_error" && typeof x.detail === "string" && (V1_ERROR_CODES.includes(x.detail) || ROBUST_ERROR_CODES.includes(x.detail))) {
    return { code: x.detail, detail: "" };
  }
  return e;
}

export class TauriBridge implements CoreBridge {
  readonly canPickFolder = true;
  private readonly call: Invoke;
  /** Funnet oppdatering fra siste sjekk; `installUpdate` bruker den. */
  private pending: UpdateHandle | null = null;

  constructor(
    call: Invoke = invoke,
    private readonly updater: UpdaterApi = tauriUpdater,
    private readonly pick: PickDirectory = pickDirectory,
    /** Hvor lenge appen kan leve etter ferdig nedlasting før installasjonen regnes som stoppet (ms). På Windows avslutter appen seg selv med en gang installeren er startet. */
    private readonly stallMs = 90_000,
  ) {
    this.call = (async <T>(...a: [string, Record<string, unknown>?]): Promise<T> => {
      try {
        return await call<T>(...a);
      } catch (e) {
        throw normalizeError(e);
      }
    }) as Invoke;
  }

  getState(): Promise<AppState> {
    return this.call<AppState>("get_state");
  }
  startScan(full: boolean): Promise<void> {
    return this.call<void>("start_scan", { full });
  }
  listCards(kind: KindCode, limit: number, cursor: number | null = null): Promise<CardPage> {
    return this.call<CardPage>("list_cards", { kind, limit, cursor });
  }
  decide(ids: number[], decision: Decision, confirmed?: string[]): Promise<number> {
    return this.call<number>("decide_cards", confirmed && confirmed.length > 0 ? { ids, decision, confirmed } : { ids, decision });
  }
  setKeeper(group: number, asset: number): Promise<void> {
    return this.call<void>("set_keeper", { group, keeper: asset });
  }
  undo(): Promise<number> {
    return this.call<number>("undo");
  }
  /** «Tøm» via Papirkurv (standard). Permanent sletting har egen bekreftelse og ligger ikke her. */
  async purge(): Promise<number> {
    const r = await this.call<{ purged: number }>("empty_trash");
    return r.purged;
  }
  emptyTrash(permanent: PermanentAck | null = null): Promise<EmptyResult> {
    return this.call<EmptyResult>("empty_trash", { permanent });
  }
  listTrashed(): Promise<TrashedItem[]> {
    return this.call<TrashedItem[]>("list_trashed");
  }
  restore(assets: number[]): Promise<RestoreResult> {
    return this.call<RestoreResult>("restore_trashed", { ids: assets });
  }
  restoreAll(): Promise<RestoreResult> {
    return this.call<RestoreResult>("restore_all_trashed");
  }
  pauseScan(): Promise<void> {
    return this.call<void>("pause_scan");
  }
  resumeScan(): Promise<void> {
    return this.call<void>("resume_scan");
  }
  cancelScan(): Promise<void> {
    return this.call<void>("cancel_scan");
  }
  getLibrary(): Promise<string | null> {
    return this.call<string | null>("get_library");
  }
  pickFolder(title?: string): Promise<string | null> {
    return this.pick(title);
  }
  async setLibrary(path: string): Promise<void> {
    await this.call("set_library", { path });
  }
  listLibraryRoots(): Promise<LibraryRoot[]> {
    return this.call<LibraryRoot[]>("list_library_roots");
  }
  addLibraryRoot(path: string): Promise<LibraryRoot[]> {
    return this.call<LibraryRoot[]>("add_library_root", { path });
  }
  removeLibraryRoot(key: number): Promise<LibraryRoot[]> {
    return this.call<LibraryRoot[]>("remove_library_root", { key });
  }
  getFirstRun(): Promise<boolean> {
    return this.call<boolean>("get_first_run");
  }
  completeOnboarding(): Promise<void> {
    return this.call<void>("complete_onboarding");
  }
  getSettings(): Promise<AppSettings> {
    return this.call<AppSettings>("get_settings");
  }
  setTrashDays(days: number): Promise<AppSettings> {
    return this.call<AppSettings>("set_trash_days", { days });
  }

  // ---- Beta-kanal: oppdatering (M9) ----
  async getAppVersion(): Promise<string> {
    if (!this.updater.available()) return "dev";
    try {
      return await this.updater.getVersion();
    } catch {
      return "dev";
    }
  }
  getUpdateDownloadUrl(): Promise<string> {
    return this.call<string>("get_update_download_url");
  }
  async checkForUpdate(): Promise<UpdateCheck> {
    if (!this.updater.available()) {
      throw { code: "unsupported", detail: "Oppdatering virker bare i den installerte appen (ikke i nettleser eller utviklingsmodus)." };
    }
    let update: UpdateHandle | null;
    try {
      update = await this.updater.check();
    } catch (e) {
      throw { code: "update_check_failed", detail: String(e) };
    }
    this.pending = update;
    if (!update) return { available: false };
    return { available: true, version: update.version, notes: update.body ?? undefined, date: update.date ?? undefined };
  }
  async installUpdate(onProgress: (done: number, total: number | null) => void): Promise<void> {
    const update = this.pending;
    if (!update) throw { code: "no_update", detail: "Ingen oppdatering er funnet. Sjekk først." };
    let done = 0;
    let total: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let arm: () => void = () => undefined;
    // Lever vi fortsatt lenge etter «Finished», ble vi verken avsluttet eller erstattet: installasjonen har stoppet.
    const stalled = new Promise<never>((_, reject) => {
      arm = () => { timer ??= setTimeout(() => reject({ code: "update_install_stalled", detail: "Installasjonen ble ikke fullført." }), this.stallMs); };
    });
    try {
      await Promise.race([stalled, update.downloadAndInstall((e) => {
        if (e.event === "Started") {
          total = e.data?.contentLength ?? null;
          onProgress(0, total);
        } else if (e.event === "Progress") {
          done += e.data?.chunkLength ?? 0;
          onProgress(done, total);
        } else if (e.event === "Finished") {
          onProgress(total ?? done, total);
          arm();
        }
      })]);
    } catch (e) {
      if ((e as { code?: string } | null)?.code === "update_install_stalled") throw e;
      throw { code: "update_install_failed", detail: String(e) };
    } finally {
      clearTimeout(timer);
    }
    this.pending = null;
    await this.updater.relaunch();
  }
  getAutoUpdate(): Promise<boolean> {
    return this.call<boolean>("get_auto_update");
  }
  setAutoUpdate(on: boolean): Promise<boolean> {
    return this.call<boolean>("set_auto_update", { on });
  }
  getLanguage(): Promise<string | null> {
    return this.call<string | null>("get_language");
  }
  setLanguage(language: string): Promise<string> {
    return this.call<string>("set_language", { language });
  }

  // ---- Miniatyrer (M12) ----
  async getThumbnail(id: number): Promise<Thumbnail> {
    let dto: ThumbDto;
    try {
      dto = await this.call<ThumbDto>("get_thumbnail", { id });
    } catch (e) {
      throw thumbError(e);
    }
    return thumbFromDto(dto);
  }

  // ---- V1: tynt lag over kommandoene i src-tauri/src/lib.rs (samme navn i camelCase). Ingen forretningslogikk. ----
  protect(scope: Scope, on: boolean): Promise<void> {
    return this.call<void>("protect", { scope, on });
  }
  listProtections(): Promise<Protection[]> {
    return this.call<Protection[]>("list_protections");
  }
  listRules(): Promise<Rule[]> {
    return this.call<Rule[]>("list_rules");
  }
  saveRule(draft: RuleDraft): Promise<number> {
    return this.call<number>("save_rule", { draft });
  }
  previewRule(conditions: Condition[]): Promise<RulePreview> {
    return this.call<RulePreview>("preview_rule", { conditions });
  }
  toggleRule(id: number, enabled: boolean): Promise<void> {
    return this.call<void>("toggle_rule", { id, enabled });
  }
  deleteRule(id: number): Promise<void> {
    return this.call<void>("delete_rule", { id });
  }
  restoreRule(id: number): Promise<void> {
    return this.call<void>("restore_rule", { id });
  }
  /** Albumnavn: skallet har ennå ingen `list_albums`-kommando (Rust-side, queuet i statuslogg).
   *  Typed `unsupported` slik UI viser generisk tekst og ingen feil — ingen «dømming». */
  async listAlbums(): Promise<Album[]> {
    return this.call<Album[]>("list_albums");
  }
  listPeople(): Promise<Person[]> {
    return this.call<Person[]>("list_people");
  }
  namePerson(id: number, name: string | null): Promise<void> {
    return this.call<void>("name_person", { id, name });
  }
  mergePeople(target: number, absorbed: number): Promise<number> {
    return this.call<number>("merge_people", { target, absorbed });
  }
  unmergePerson(absorbed: number): Promise<void> {
    return this.call<void>("unmerge_person", { absorbed });
  }
  protectPerson(id: number, protect: boolean): Promise<void> {
    return this.call<void>("protect_person", { id, protect });
  }
  getFaceIndex(): Promise<boolean> {
    return this.call<boolean>("get_face_index");
  }
  setFaceIndex(enabled: boolean): Promise<void> {
    return this.call<void>("set_face_index", { enabled });
  }
  wipeFaceIndex(): Promise<number> {
    return this.call<number>("wipe_face_index");
  }
  getDashboard(): Promise<Dashboard> {
    return this.call<Dashboard>("get_dashboard");
  }
  compareSeries(series: number): Promise<SeriesCompare> {
    return this.call<SeriesCompare>("compare_series", { series });
  }
  getSuggestionSettings(): Promise<SuggestionSettings> {
    return this.call<SuggestionSettings>("get_suggestion_settings");
  }
  setSuggestionSettings(settings: SuggestionSettings): Promise<SuggestionSettings> {
    return this.call<SuggestionSettings>("set_suggestion_settings", { settings });
  }
  getThresholds(): Promise<Thresholds> {
    return this.call<Thresholds>("get_thresholds");
  }
  searchPhotos(query: SearchQuery): Promise<SearchPage> {
    return this.call<SearchPage>("search_photos", { query });
  }
  getAssetDetails(assets: number[]): Promise<AssetDetail[]> {
    return this.call<AssetDetail[]>("get_asset_details", { assets });
  }
  smartStatus(): Promise<SmartStatus> {
    return this.call<SmartStatus>("smart_status");
  }
  smartSetKey(key: string): Promise<SmartStatus> {
    return this.call<SmartStatus>("smart_set_key", { key });
  }
  smartClearKey(): Promise<SmartStatus> {
    return this.call<SmartStatus>("smart_clear_key");
  }
  smartSetEnabled(on: boolean, consent: boolean): Promise<SmartStatus> {
    return this.call<SmartStatus>("smart_set_enabled", { on, consent });
  }
  smartStart(lang: "nb" | "en"): Promise<SmartStatus> {
    return this.call<SmartStatus>("smart_start", { lang });
  }
  smartCancel(): Promise<SmartStatus> {
    return this.call<SmartStatus>("smart_cancel");
  }
  smartDeleteDescriptions(): Promise<number> {
    return this.call<number>("smart_delete_descriptions");
  }

  // ---- Robusthet (docs/v1/ROBUSTHET-KONTRAKT.md) ----
  listBackups(): Promise<Backup[]> {
    return this.call<Backup[]>("backup_list");
  }
  createBackup(): Promise<Backup> {
    return this.call<Backup>("backup_create");
  }
  restoreBackup(id: number, acknowledged: boolean): Promise<RestoreReport> {
    return this.call<RestoreReport>("backup_restore", { id, acknowledged });
  }
  undoRestoreBackup(safety: number): Promise<RestoreReport> {
    return this.call<RestoreReport>("backup_restore_undo", { safety });
  }
  checkIntegrity(): Promise<IntegrityCode> {
    return this.call<IntegrityCode>("integrity_check");
  }
  rebuildIndex(): Promise<RebuildResult> {
    return this.call<RebuildResult>("backup_rebuild_index");
  }
  getIndexingStatus(): Promise<IndexingStatus> {
    return this.call<IndexingStatus>("indexing_status");
  }
  pauseIndexing(): Promise<void> {
    return this.call<void>("indexing_pause");
  }
  resumeIndexing(): Promise<void> {
    return this.call<void>("indexing_resume");
  }
  cancelIndexing(): Promise<void> {
    return this.call<void>("indexing_cancel");
  }
  getIndexingSettings(): Promise<IndexingSettings> {
    return this.call<IndexingSettings>("get_indexing_settings");
  }
  setIndexingSettings(settings: IndexingSettings): Promise<IndexingSettings> {
    return this.call<IndexingSettings>("set_indexing_settings", { settings });
  }
  previewDiagnostics(): Promise<DiagReport> {
    return this.call<DiagReport>("diag_preview");
  }
  async exportDiagnostics(): Promise<DiagReport> {
    const saved = await this.call<{ report: DiagReport; savedPath: string }>("diag_export");
    return { ...saved.report, savedPath: saved.savedPath };
  }
}
