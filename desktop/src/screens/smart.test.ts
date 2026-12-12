// Skyanalyse (valgfri): flyten i SmartSession mot MockBridge med falsk leverandør, og at søket finner beskrivelsene.
import { describe, expect, it } from "vitest";
import { MockBridge } from "../bridge/mock-bridge";
import type { MockSmart } from "../bridge/mock-smart";
import { SmartSession } from "./smartFlow";

const KEY = "sk-ant-api03-TESTNOKKEL-abcdefghijklmnop";

async function setup() {
  const b = new MockBridge({ delayMs: 0 });
  await b.setLibrary("C:\\Bilder");
  await b.startScan(true);
  const smart = (b as unknown as { smart: MockSmart }).smart;
  const s = new SmartSession(b, () => "nb", () => undefined, 5);
  return { b, s, smart };
}

describe("skyanalyse: av som standard og trygge overganger", () => {
  it("er av uten nøkkel, og «på» krever nøkkel og samtykke", async () => {
    const { b, s } = await setup();
    await s.load();
    expect(s.state.status).toMatchObject({ enabled: false, hasKey: false, running: false });
    await expect(b.smartSetEnabled(true, true)).rejects.toMatchObject({ detail: "key_required" });
    await s.saveKey("for kort");
    expect(s.state.error).toBe("key_format");
    expect(await s.saveKey(KEY)).toBe(true);
    expect(s.state.status?.hasKey).toBe(true);
    // Statusen har aldri selve nøkkelen.
    expect(JSON.stringify(s.state.status)).not.toContain("TESTNOKKEL");
    await expect(b.smartSetEnabled(true, false)).rejects.toMatchObject({ detail: "consent_required" });
    s.requestOn();
    expect(s.state.consent).toBe(true);
    expect(s.state.status?.enabled).toBe(false);
    s.cancelConsent();
    expect(s.state.consent).toBe(false);
    expect(s.state.status?.enabled).toBe(false);
    s.dispose();
  });

  it("samtykke slår på og starter; beskrivelsene gjør at søket finner bilder", async () => {
    const { b, s, smart } = await setup();
    await s.load();
    await s.saveKey(KEY);
    expect((await b.searchPhotos({ text: "strand" })).total).toBe(0);
    s.requestOn();
    expect(await s.confirmOn()).toBe(true);
    await smart.whenIdle();
    await s.load();
    const st = s.state.status!;
    expect(st.enabled).toBe(true);
    expect(st.described).toBe(st.eligible);
    expect((await b.searchPhotos({ text: "strand" })).total).toBeGreaterThan(0);
    // Sletting krever åpen bekreftelse og rører ikke bildene.
    expect(await s.confirmDeleteAll()).toBe(false);
    s.requestDelete();
    expect(await s.confirmDeleteAll()).toBe(true);
    expect(s.state.deleted).toBe(st.eligible);
    expect((await b.searchPhotos({ text: "strand" })).total).toBe(0);
    expect((await b.searchPhotos({})).total).toBe(st.eligible);
    s.dispose();
  });

  it("feil fra leverandøren stopper jobben og vises som kode", async () => {
    const { b, s, smart } = await setup();
    await s.load();
    await s.saveKey("sk-ant-api03-UGYLDIG-abcdefghijklmnopqrst");
    s.requestOn();
    await s.confirmOn();
    await smart.whenIdle();
    expect((await b.smartStatus()).lastError).toBe("invalid_key");
    s.dispose();
  });

  it("fjerning av nøkkelen slår funksjonen av", async () => {
    const { b, s } = await setup();
    await s.load();
    await s.saveKey(KEY);
    s.requestOn();
    await s.confirmOn();
    await s.removeKey();
    expect(await b.smartStatus()).toMatchObject({ enabled: false, hasKey: false });
    s.dispose();
  });
});
