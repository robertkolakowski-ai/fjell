// Falsk leverandør for skyanalysen (docs/v1/SMARTSOK.md): lar UI og e2e kjøre hele flyten uten nett. Ingen ekte kall.
// Samme regler som skallet: av som standard, nøkkelen vises aldri igjen, samtykke kreves for å slå på, grense per økt.
import type { SmartErrorCode, SmartStatus } from "./types-smart";
import { validSmartKey } from "./types-smart";

export const MOCK_SESSION_LIMIT = 200;

const bad = (detail: string): { code: string; detail: string } => ({ code: "bad_request", detail });

const CAPTIONS: Record<"nb" | "en", string[]> = {
  nb: [
    "Hund på stranda, hund, strand, sommer",
    "Fjell og snø om vinteren, fjell, snø, skitur",
    "Bursdagskake med lys, kake, bursdag, fest",
    "Solnedgang over fjorden, solnedgang, fjord, båt",
    "Barn som leker i hagen, barn, hage, lek",
  ],
  en: [
    "A dog on the beach, dog, beach, summer",
    "Mountains and snow in winter, mountain, snow, skiing",
    "Birthday cake with candles, cake, birthday, party",
    "Sunset over the fjord, sunset, fjord, boat",
    "Children playing in the garden, children, garden, play",
  ],
};

export class MockSmart {
  /** Beskrivelse (med nøkkelord) per bilde. */
  readonly captions = new Map<number, string>();
  private enabled = false;
  private hasKey = false;
  private badKey = false;
  private running = false;
  private cancelled = false;
  private sent = 0;
  private error: SmartErrorCode | null = null;
  private idle: Array<() => void> = [];

  constructor(private readonly assets: () => number[], private readonly delayMs = 15) {}

  status(): SmartStatus {
    const all = this.assets();
    return {
      enabled: this.enabled, hasKey: this.hasKey, running: this.running,
      described: all.filter((a) => this.captions.has(a)).length, eligible: all.length,
      sentThisSession: this.sent, sessionLimit: MOCK_SESSION_LIMIT, lastError: this.error,
      provider: "anthropic", model: "claude-haiku-5-5",
    };
  }

  setKey(key: string): SmartStatus {
    const k = key.trim();
    if (!validSmartKey(k)) throw bad("key_format");
    this.hasKey = true;
    // Prøvenøkkel for å vise feilbildet i UI og e2e.
    this.badKey = k.includes("UGYLDIG");
    this.error = null;
    return this.status();
  }

  clearKey(): SmartStatus {
    this.cancelled = true;
    this.hasKey = false;
    this.enabled = false;
    return this.status();
  }

  setEnabled(on: boolean, consent: boolean): SmartStatus {
    if (on) {
      if (!consent) throw bad("consent_required");
      if (!this.hasKey) throw bad("key_required");
    } else {
      this.cancelled = true;
    }
    this.enabled = on;
    return this.status();
  }

  start(lang: "nb" | "en"): SmartStatus {
    if (!this.enabled) throw bad("disabled");
    if (this.running) return this.status();
    this.running = true;
    this.cancelled = false;
    this.error = null;
    const texts = CAPTIONS[lang === "en" ? "en" : "nb"];
    const step = (): void => {
      const next = this.assets().find((a) => !this.captions.has(a));
      if (this.cancelled || !this.enabled || next === undefined) return this.finish();
      if (this.sent >= MOCK_SESSION_LIMIT) { this.error = "session_limit"; return this.finish(); }
      this.sent += 1;
      if (this.badKey) { this.error = "invalid_key"; return this.finish(); }
      this.captions.set(next, texts[next % texts.length] as string);
      setTimeout(step, this.delayMs);
    };
    setTimeout(step, this.delayMs);
    return this.status();
  }

  cancel(): SmartStatus {
    this.cancelled = true;
    return this.status();
  }

  deleteAll(): number {
    this.cancelled = true;
    const n = this.captions.size;
    this.captions.clear();
    return n;
  }

  /** Lover som løses når jobben står stille (til tester). */
  whenIdle(): Promise<void> {
    return this.running ? new Promise((r) => this.idle.push(r)) : Promise.resolve();
  }

  private finish(): void {
    this.running = false;
    for (const r of this.idle.splice(0)) r();
  }
}
