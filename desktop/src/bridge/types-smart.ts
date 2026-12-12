// Typer for valgfri skyanalyse til søk med vanlig språk (docs/v1/SMARTSOK.md). Speiler fjell-shell::smart (`SmartStatusDto`).
// Av som standard. Nøkkelen sendes inn én gang (`smartSetKey`) og kommer aldri tilbake: bare `hasKey`.

export type SmartErrorCode = "invalid_key" | "rate_limited" | "offline" | "unavailable" | "rejected" | "bad_answer" | "session_limit" | "internal";

export interface SmartStatus {
  enabled: boolean;
  hasKey: boolean;
  running: boolean;
  /** Bilder som har fått beskrivelse. */
  described: number;
  /** Bilder som kan få beskrivelse (aktive). */
  eligible: number;
  sentThisSession: number;
  sessionLimit: number;
  lastError: SmartErrorCode | null;
  provider: string;
  model: string;
}

/** Samme formsjekk som skallet (`valid_key`): 20 til 300 tegn, bare bokstaver, tall, `-` og `_`. */
export function validSmartKey(k: string): boolean {
  return k.length >= 20 && k.length <= 300 && /^[A-Za-z0-9_-]+$/.test(k);
}
