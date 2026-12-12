// Skyanalyse til søk med vanlig språk i Innstillinger (docs/v1/SMARTSOK.md). Av som standard. «På» krever lagret nøkkel og
// samtykkedialogen; nettkallet gjøres av skallet. Nøkkelen holdes aldri i tilstanden: feltet tømmes straks etter lagring.
import type { CoreBridge } from "../bridge/core-bridge";
import type { BridgeError } from "../bridge/types";
import type { SmartStatus } from "../bridge/types-smart";

export interface SmartState {
  phase: "loading" | "ready" | "error";
  status: SmartStatus | null;
  /** Samtykkedialogen er åpen. */
  consent: boolean;
  /** Slettedialogen er åpen. */
  confirmDelete: boolean;
  busy: boolean;
  /** Antall beskrivelser slettet i siste sletting. */
  deleted: number | null;
  /** Feilkode fra grensen (`key_format`, `no_library` ...), ellers null. */
  error: string | null;
}

export const initialSmart: SmartState = { phase: "loading", status: null, consent: false, confirmDelete: false, busy: false, deleted: null, error: null };

export const POLL_MS = 1000;

export class SmartSession {
  state: SmartState = initialSmart;
  private gone = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly b: CoreBridge,
    private readonly lang: () => "nb" | "en",
    private readonly onChange: (s: SmartState) => void = () => undefined,
    private readonly pollMs = POLL_MS,
  ) {}

  dispose(): void {
    this.gone = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private set(patch: Partial<SmartState>): void {
    if (this.gone) return;
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  private fail(e: unknown): string {
    const x = e as BridgeError;
    return x?.detail || x?.code || "core_error";
  }

  private take(status: SmartStatus, patch: Partial<SmartState> = {}): void {
    this.set({ status, ...patch });
    this.schedule();
  }

  /** Mens jobben kjører, leses status jevnlig (fremdrift og feil). */
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.gone || !this.state.status?.running) return;
    this.timer = setTimeout(() => void this.refresh(), this.pollMs);
  }

  private async refresh(): Promise<void> {
    try {
      this.take(await this.b.smartStatus());
    } catch {
      /* neste runde prøver igjen */
      this.schedule();
    }
  }

  async load(): Promise<void> {
    try {
      this.take(await this.b.smartStatus(), { phase: "ready" });
    } catch {
      this.set({ phase: "error" });
    }
  }

  private async run(f: () => Promise<SmartStatus>, patch: Partial<SmartState> = {}): Promise<boolean> {
    if (this.state.busy) return false;
    this.set({ busy: true, error: null });
    try {
      this.take(await f(), { busy: false, ...patch });
      return true;
    } catch (e) {
      this.set({ busy: false, error: this.fail(e), ...patch.consent === undefined ? {} : { consent: false } });
      return false;
    }
  }

  /** Lagrer nøkkelen. Kallerens felt skal tømmes uansett utfall. */
  saveKey(key: string): Promise<boolean> {
    return this.run(() => this.b.smartSetKey(key), { deleted: null });
  }

  removeKey(): Promise<boolean> {
    return this.run(() => this.b.smartClearKey(), { deleted: null });
  }

  /** «På» åpner samtykkedialogen; ingenting slås på før bekreftelsen. */
  requestOn(): void {
    this.set({ consent: true, deleted: null, error: null });
  }

  cancelConsent(): void {
    this.set({ consent: false });
  }

  /** Bekreftet samtykke: slår på og starter jobben i bakgrunnen. */
  async confirmOn(): Promise<boolean> {
    if (!this.state.consent) return false;
    const ok = await this.run(() => this.b.smartSetEnabled(true, true), { consent: false });
    if (!ok) return false;
    return this.start();
  }

  async turnOff(): Promise<boolean> {
    return this.run(() => this.b.smartSetEnabled(false, false), { deleted: null });
  }

  start(): Promise<boolean> {
    return this.run(() => this.b.smartStart(this.lang()));
  }

  cancel(): Promise<boolean> {
    return this.run(() => this.b.smartCancel());
  }

  requestDelete(): void {
    this.set({ confirmDelete: true, deleted: null, error: null });
  }

  cancelDelete(): void {
    if (!this.state.busy) this.set({ confirmDelete: false });
  }

  /** Sletter beskrivelsene (bare når bekreftelsesdialogen er åpen). Bildene røres ikke. */
  async confirmDeleteAll(): Promise<boolean> {
    if (!this.state.confirmDelete || this.state.busy) return false;
    this.set({ busy: true, error: null });
    try {
      const n = await this.b.smartDeleteDescriptions();
      this.take(await this.b.smartStatus(), { busy: false, confirmDelete: false, deleted: n });
      return true;
    } catch (e) {
      this.set({ busy: false, confirmDelete: false, error: this.fail(e) });
      return false;
    }
  }
}
