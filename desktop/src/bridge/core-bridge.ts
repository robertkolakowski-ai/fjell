// CoreBridge: felles grensesnitt for Tauri og mock. All UI går via dette (ingen direkte invoke).
import type {
  AppSettings, AppState, CardPage, Decision, EmptyResult, KindCode, LibraryRoot, PermanentAck, RestoreResult, Thumbnail, TrashedItem, UpdateCheck,
} from "./types";
import type {
  Album, Condition, Dashboard, Person, Protection, Rule, RuleDraft, RulePreview, Scope, SeriesCompare, SuggestionSettings, Thresholds,
} from "./types-v1";
import type { AssetDetail, SearchPage, SearchQuery } from "./types-search";
import type { SmartStatus } from "./types-smart";
import type {
  Backup, DiagReport, RebuildResult, IndexingSettings, IndexingStatus, IntegrityCode, RestoreReport,
} from "./types-robust";

export interface CoreBridge {
  getState(): Promise<AppState>;
  startScan(full: boolean): Promise<void>;
  listCards(kind: KindCode, limit: number, cursor?: number | null): Promise<CardPage>;
  /**
   * Papirkurv/behold. Returnerer batch-id (ett angre). Aldri hard sletting.
   * `confirmed`: konsekvenskoder brukeren har bekreftet etter en `ack_required` (f.eks. `protected_by_scope`).
   */
  decide(ids: number[], decision: Decision, confirmed?: string[]): Promise<number>;
  /** Bytter keeper i en gruppe (K2). `asset` må være gruppens keeper eller et av gruppens forslag. Ingen filer røres. */
  setKeeper(group: number, asset: number): Promise<void>;
  /** Angrer siste batch. Returnerer batch-id. */
  undo(): Promise<number>;
  /** Tømmer «Nylig slettet» via Papirkurv. Returnerer antall tømt. */
  purge(): Promise<number>;
  /** «Tøm» med valg: Windows Papirkurv (standard) eller permanent (krever `PermanentAck`: avkrysning + riktig antall). */
  emptyTrash(permanent?: PermanentAck | null): Promise<EmptyResult>;
  /** Alle bilder i «Nylig slettet», eldste først. */
  listTrashed(): Promise<TrashedItem[]>;
  /** Gjenoppretter valgte bilder fra «Nylig slettet». Umiddelbart, uten bekreftelse. Filer flyttes tilbake fra karantenen. */
  restore(assets: number[]): Promise<RestoreResult>;
  /** Gjenoppretter alt i «Nylig slettet». */
  restoreAll(): Promise<RestoreResult>;
  /** Pause: avbryter skannet og husker det. Det som er funnet beholdes. */
  pauseScan(): Promise<void>;
  /** Fortsett etter pause (ny skanning; ferdig analyserte bilder hoppes over). */
  resumeScan(): Promise<void>;
  /** Avbryt skann. Det som er funnet beholdes. */
  cancelScan(): Promise<void>;
  /** Valgt biblioteksmappe, eller null. */
  getLibrary(): Promise<string | null>;
  /** Finnes et system-mappevalg («Bla …»)? Bare i Tauri (eller mock med testalternativ). Ellers skjules/deaktiveres knappen med forklaring. */
  readonly canPickFolder: boolean;
  /** Åpner systemets mappevalg. Returnerer valgt sti, eller null hvis brukeren avbrøt. Setter ikke biblioteket: kall `setLibrary` etter bekreftelse. Avvises med `unsupported` uten mappevalg. */
  pickFolder(title?: string): Promise<string | null>;
  /** Velger mappe (sti). Kjernen skanner én mappe om gangen: en ny mappe erstatter den forrige. */
  setLibrary(path: string): Promise<void>;

  // ---- Flere mapper i ett bibliotek (docs/mvp/FLERE-MAPPER.md). UI kommer i bølge 2. ----
  /** Bibliotekets mapper med tall per mappe (antall, størrelse, video, «Nylig slettet», tilkoblet). */
  listLibraryRoots(): Promise<LibraryRoot[]>;
  /** Legger til en mappe. Avvises med `not_a_folder`, `root_overlap` (ligger i/rundt en annen mappe) eller `root_has_quarantine`. Bildene kommer ved neste skanning. Ingen filer røres. */
  addLibraryRoot(path: string): Promise<LibraryRoot[]>;
  /** Tar ut en mappe (`key` fra `LibraryRoot`). Avvises med `root_is_primary` eller `root_has_trash` (gjenopprett eller tøm først). Ingen filer røres. */
  removeLibraryRoot(key: number): Promise<LibraryRoot[]>;
  /** Første gang appen kjøres: onboarding skal vises. */
  getFirstRun(): Promise<boolean>;
  /** Onboarding er gjennomført. Vises ikke på nytt. */
  completeOnboarding(): Promise<void>;
  getSettings(): Promise<AppSettings>;
  /** Papirkurvfrist i dager (1 til 365). Gjelder nye elementer. */
  setTrashDays(days: number): Promise<AppSettings>;

  // ---- Beta-kanal: oppdatering (M9) ----
  /** Installert appversjon. «dev» utenfor den installerte appen. */
  getAppVersion(): Promise<string>;
  /** Spør oppdateringstjenesten (sender bare appversjon og operativsystem). Kalles bare når brukeren ber om det, eller ved oppstart når auto er på. */
  checkForUpdate(): Promise<UpdateCheck>;
  /** Laster ned, installerer og starter appen på nytt. `total` er null når størrelsen er ukjent. Kalles aldri uten at brukeren har trykket. */
  installUpdate(onProgress: (done: number, total: number | null) => void): Promise<void>;
  /** Reservevei når installasjonen feiler: adressen til siste utgivelse. Vises som tekst og kan kopieres; appen åpner den aldri selv. */
  getUpdateDownloadUrl(): Promise<string>;
  /** «Sjekk automatisk ved oppstart». Standard av. */
  getAutoUpdate(): Promise<boolean>;
  setAutoUpdate(on: boolean): Promise<boolean>;
  /** Lagret språkvalg i skallet («system», «nb», «en»), eller null = aldri valgt (frontend migrerer sitt eget). */
  getLanguage(): Promise<string | null>;
  /** Lagrer språkvalget i skallet. Returnerer lagret verdi. «pseudo» avvises av skallet. */
  setLanguage(language: string): Promise<string>;

  // ---- Miniatyrer (M12) ----
  /** Miniatyr (256 px lengste side) for et bilde. `id` er `asset` på kort og Papirkurv-rader (AssetId). Avvises med en `ThumbErrorCode`. Cache, kø og avbryting ligger i `thumbs.ts`, ikke her. */
  getThumbnail(id: number): Promise<Thumbnail>;

  // ---- V1: beskyttelse, regler, personer, oversikt, serier og forslagsinnstillinger (docs/v1/V1-PLAN.md) ----
  // Sikkerhet: ingenting her sletter bilder. `protect(.., false)`, `deleteRule` og `mergePeople` kan angres
  // (`protect(.., true)`, `restoreRule`, `unmergePerson`). `wipeFaceIndex` fjerner bare avledede ansiktsdata og må
  // bekreftes av brukeren først. Feil er koder (`BridgeError`), aldri tekst.

  /** Slår beskyttelse av (`on`) eller fra for bilde, mappe, album eller person. Kan angres med motsatt kall. */
  protect(scope: Scope, on: boolean): Promise<void>;
  listProtections(): Promise<Protection[]>;

  /** Forslagsregler. De foreslår bare; ingenting slettes eller flyttes av dem. */
  listRules(): Promise<Rule[]>;
  /** Oppretter (`draft.id` null) eller endrer. Returnerer regelens id. Avvises med `empty_rule`, `empty_name`, `name_too_long`, `invalid_condition`, `rule_not_found`. */
  saveRule(draft: RuleDraft): Promise<number>;
  previewRule(conditions: Condition[]): Promise<RulePreview>;
  toggleRule(id: number, enabled: boolean): Promise<void>;
  /** Mykt: regelen skjules og kan hentes tilbake med `restoreRule`. */
  deleteRule(id: number): Promise<void>;
  restoreRule(id: number): Promise<void>;

  /** Albumnavn til regelvillkoren «i album». Avvises med `unsupported` der skallet/kjernen ikke har
   *  albumliste ennå: UI viser da generisk tekst (ingen feil, ingen «dømming»). */
  listAlbums(): Promise<Album[]>;

  /** Personer (tom liste når ansiktsindeksen er av). */
  listPeople(): Promise<Person[]>;
  /** `null` fjerner navnet. Navnet er brukerens eget og blir på enheten. */
  namePerson(id: number, name: string | null): Promise<void>;
  /** Slår `absorbed` inn i `target`. Returnerer personen som ble stående. Angres med `unmergePerson(absorbed)`. */
  mergePeople(target: number, absorbed: number): Promise<number>;
  unmergePerson(absorbed: number): Promise<void>;
  protectPerson(id: number, protect: boolean): Promise<void>;
  /** Ansiktsindeksen er av som standard. */
  getFaceIndex(): Promise<boolean>;
  setFaceIndex(enabled: boolean): Promise<void>;
  /** Sletter ansiktsdata og personer (ikke bilder). Returnerer antall ansikter slettet. Kan ikke angres: bekreft først. */
  wipeFaceIndex(): Promise<number>;

  getDashboard(): Promise<Dashboard>;
  /** Medlemmene i en serie med forslått behold-kandidat først. Avvises med `unknown_series`. */
  compareSeries(series: number): Promise<SeriesCompare>;
  getSuggestionSettings(): Promise<SuggestionSettings>;
  setSuggestionSettings(settings: SuggestionSettings): Promise<SuggestionSettings>;
  getThresholds(): Promise<Thresholds>;

  /**
   * Lokalt søk på metadata (docs/v1/SOK.md): filnavn, mappe, periode, type og kamera-EXIF. Skjer i kjernen mot indeksen;
   * ingenting sendes ut av maskinen og ingenting endres. Treffene kan åpnes og vises, men ikke slettes herfra:
   * sletting går via de vanlige, trygge flytene.
   */
  searchPhotos(query: SearchQuery): Promise<SearchPage>;
  /**
   * Filnavn, mappe, dato, oppløsning og størrelse for bilder i en gruppe (detaljpanelet, Rydd fase C). Bare lesing, skjer i
   * kjernen; navn og mappe vises bare lokalt. Maks 50 bilder per kall (`bad_request` over det). Ukjente bilder hoppes over.
   */
  getAssetDetails(assets: number[]): Promise<AssetDetail[]>;
  // Valgfri skyanalyse til søk med vanlig språk (docs/v1/SMARTSOK.md). Av som standard; nettkallet gjøres av skallet, aldri av
  // frontend. `smartSetEnabled(true, ..)` krever `consent: true` fra samtykkedialogen. Nøkkelen kommer aldri tilbake.
  smartStatus(): Promise<SmartStatus>;
  smartSetKey(key: string): Promise<SmartStatus>;
  smartClearKey(): Promise<SmartStatus>;
  smartSetEnabled(on: boolean, consent: boolean): Promise<SmartStatus>;
  smartStart(lang: "nb" | "en"): Promise<SmartStatus>;
  smartCancel(): Promise<SmartStatus>;
  /** Sletter alle lagrede beskrivelser (ikke bilder). Gir antallet. */
  smartDeleteDescriptions(): Promise<number>;

  // ---- Robusthet: sikkerhetskopi av indeksen, indeksering og diagnose (docs/v1/ROBUSTHET-KONTRAKT.md) ----
  // Sikkerhet: en kopi inneholder bare Fjells egen indeks, aldri bilder. `restoreBackup` krever avkrysning
  // (`acknowledged`) og kan angres med `undoRestoreBackup`. Ingenting her sletter eller endrer bilder, og ingenting
  // sendes ut av maskinen. Feil er koder (`BridgeError`, se `ROBUST_ERROR_CODES`), aldri tekst.

  /** Kopier av indeksen, nyeste først. */
  listBackups(): Promise<Backup[]>;
  /** Tar en kopi nå (`manual`). Avvises med `backup_failed` (f.eks. når indeksen ikke er hel). */
  createBackup(): Promise<Backup>;
  /**
   * Erstatter indeksen med kopien `id`. `acknowledged` er brukerens avkrysning; uten den avvises kallet med `backup_ack_required`.
   * Kjernen tar først en `pre_restore`-kopi (`RestoreReport.safety`). Avvises også med `backup_not_found`, `backup_corrupt`, `index_busy`.
   */
  restoreBackup(id: number, acknowledged: boolean): Promise<RestoreReport>;
  /** Angrer en gjenoppretting: setter kopien `safety` tilbake. Krever ingen bekreftelse. */
  undoRestoreBackup(safety: number): Promise<RestoreReport>;
  /** Sjekker at indeksen er hel. Alt annet enn `ok` gir trygg modus. Uten bibliotek: `ok`. */
  checkIntegrity(): Promise<IntegrityCode>;

  /** Trygg modus: legger den ødelagte indeksen til side (aldri slettet) og bygger en ny. Bildene røres ikke. */
  rebuildIndex(): Promise<RebuildResult>;
  /** Status for indeksering (bakgrunnsskann). */
  getIndexingStatus(): Promise<IndexingStatus>;
  /** Avvises med `indexing_not_running` når ingenting indekseres. */
  pauseIndexing(): Promise<void>;
  resumeIndexing(): Promise<void>;
  /** Det som er funnet beholdes. Avvises med `indexing_not_running`. */
  cancelIndexing(): Promise<void>;
  getIndexingSettings(): Promise<IndexingSettings>;
  /** Avvises med `indexing_invalid_settings` (ukjent prioritet, tråder utenfor 0..=64). Returnerer lagret verdi. */
  setIndexingSettings(settings: IndexingSettings): Promise<IndexingSettings>;

  /** Diagnoserapport slik brukeren ser den før eksport: tall, koder og redigert tekst. Ingen stier, filnavn eller bilder. */
  previewDiagnostics(): Promise<DiagReport>;
  /** Samme innhold til eksport. Appen sender aldri rapporten noe sted selv. */
  exportDiagnostics(): Promise<DiagReport>;
}
