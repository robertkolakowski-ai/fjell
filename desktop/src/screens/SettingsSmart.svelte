<!-- Innstillinger: søk med vanlig språk (valgfri skyanalyse, docs/v1/SMARTSOK.md). Av som standard. Her limer eieren inn
     API-nøkkelen (feltet tømmes straks etter lagring, og nøkkelen vises aldri igjen). «På» krever nøkkel og samtykkedialogen.
     Tilstand i smartFlow.ts. -->
<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { CoreBridge } from "../bridge/core-bridge";
  import { useBridge } from "../context";
  import { Banner, Button, Card, LiveRegion, SegmentedControl } from "../lib";
  import { getLocale, tr } from "../lib/i18n";
  import SmartConsent from "./SmartConsent.svelte";
  import { initialSmart, SmartSession, type SmartState } from "./smartFlow";
  import "./sheet.css";

  interface Props {
    bridge?: CoreBridge;
  }
  let { bridge }: Props = $props();
  // svelte-ignore state_referenced_locally
  const b = useBridge(bridge);
  const session = new SmartSession(b, () => (getLocale() === "en" ? "en" : "nb"), (s) => (view = s));

  let view: SmartState = $state(initialSmart);
  let keyInput = $state("");
  let deleteSheet: HTMLDialogElement | undefined = $state();

  const st = $derived(view.status);
  const ready = $derived(view.phase === "ready" && st !== null);
  const options = $derived([
    { value: "on", label: $tr("settings.smart.state.on") },
    { value: "off", label: $tr("settings.smart.state.off") },
  ]);
  const ERRORS = ["key_format", "no_library", "invalid_key", "rate_limited", "offline", "unavailable", "rejected", "bad_answer", "session_limit", "internal"] as const;
  type ErrCode = (typeof ERRORS)[number];
  const errKey = (code: string): `settings.smart.err.${ErrCode}` | "err.generic" =>
    (ERRORS as readonly string[]).includes(code) ? (`settings.smart.err.${code as ErrCode}` as const) : "err.generic";
  const shownError = $derived(view.error ?? st?.lastError ?? null);
  const announce = $derived(view.deleted !== null ? $tr("settings.smart.deleted", { count: view.deleted }) : "");

  $effect(() => {
    if (!deleteSheet) return;
    if (view.confirmDelete && !deleteSheet.open) deleteSheet.showModal();
    else if (!view.confirmDelete && deleteSheet.open) deleteSheet.close();
  });

  // «På» blir bare valgt etter samtykke: ved avbrudd settes den native radioknappen tilbake til faktisk tilstand.
  $effect(() => {
    const want = st?.enabled ? "on" : "off";
    if (view.consent) return;
    for (const i of document.querySelectorAll<HTMLInputElement>('input[name="smart-enabled"]')) i.checked = i.value === want;
  });

  async function save(): Promise<void> {
    const k = keyInput;
    keyInput = ""; // feltet tømmes uansett utfall; nøkkelen blir aldri i tilstanden
    if (k.trim()) await session.saveKey(k);
  }

  onMount(() => void session.load());
  onDestroy(() => session.dispose());
</script>

<Card heading={$tr("settings.smart.title")}>
  <div class="body">
    <p class="muted">{$tr("settings.smart.description")}</p>

    {#if ready && st}
      {#if !st.hasKey}
        <form class="block" onsubmit={(e) => { e.preventDefault(); void save(); }}>
          <label class="lbl" for="smart-key">{$tr("settings.smart.key.label")}</label>
          <input id="smart-key" class="field" type="password" autocomplete="off" spellcheck="false" bind:value={keyInput} aria-describedby="smart-key-d" disabled={view.busy} />
          <p id="smart-key-d" class="muted">{$tr("settings.smart.key.hint")}</p>
          <div><Button type="submit" disabled={view.busy || !keyInput.trim()}>{$tr("settings.smart.key.save")}</Button></div>
        </form>
      {:else}
        <div class="block">
          <p>{$tr("settings.smart.key.have")}</p>
          <div><Button disabled={view.busy} onclick={() => void session.removeKey()}>{$tr("settings.smart.key.remove")}</Button></div>
        </div>
      {/if}

      <div class="block">
        <div class="line">
        <p id="sm-l" class="lbl">{$tr("settings.smart.toggle")}</p>
        <SegmentedControl name="smart-enabled" {options} value={st.enabled ? "on" : "off"} disabled={view.busy || !st.hasKey}
          ariaLabelledby="sm-l" ariaDescribedby="sm-d"
          onchange={(v) => { if (v === "on") session.requestOn(); else void session.turnOff(); }} />
        </div>
        <p id="sm-d" class="muted">{st.enabled ? $tr("settings.smart.on.note") : $tr("settings.smart.off.note")}</p>
      </div>

      {#if st.enabled}
        <div class="block">
          <p>{$tr("settings.smart.progress", { described: st.described, eligible: st.eligible })}</p>
          <p class="muted">{$tr("settings.smart.session", { sent: st.sentThisSession, limit: st.sessionLimit })}</p>
          {#if st.running}<p role="status">{$tr("settings.smart.running")}</p>{/if}
          <div class="row">
            {#if st.running}
              <Button disabled={view.busy} onclick={() => void session.cancel()}>{$tr("settings.smart.stop")}</Button>
            {:else}
              <Button disabled={view.busy || st.described >= st.eligible} onclick={() => void session.start()}>{$tr("settings.smart.start")}</Button>
            {/if}
          </div>
        </div>
      {/if}

      {#if st.described > 0}
        <div class="block">
          <div><Button variant="danger" disabled={view.busy} onclick={() => session.requestDelete()}>{$tr("settings.smart.delete")}</Button></div>
        </div>
      {/if}
    {:else if view.phase === "error"}
      <Banner tone="danger" role="alert"><p>{$tr("err.generic")}</p></Banner>
    {:else}
      <p role="status" class="muted">{$tr("common.loading")}</p>
    {/if}

    {#if view.deleted !== null}
      <Banner tone="ok" role="status"><p>{$tr("settings.smart.deleted", { count: view.deleted })}</p></Banner>
    {/if}
    {#if shownError}
      <Banner tone="danger" role="alert"><p>{$tr(errKey(shownError))}</p></Banner>
    {/if}
  </div>
</Card>
<LiveRegion message={announce} />

<SmartConsent open={view.consent} busy={view.busy} limit={st?.sessionLimit ?? 0} onconfirm={() => void session.confirmOn()} oncancel={() => session.cancelConsent()} />

<!-- Slettedialogen: «Avbryt» er først og standard. Bare beskrivelsene slettes, aldri bilder. -->
<dialog class="sheet" bind:this={deleteSheet} aria-labelledby="sd-t" onclose={() => session.cancelDelete()} oncancel={(e) => { if (view.busy) e.preventDefault(); }}>
  <div class="sheet-body">
    <h2 id="sd-t">{$tr("settings.smart.delete.title")}</h2>
    <p>{$tr("settings.smart.delete.body")}</p>
  </div>
  <div class="sheet-actions">
    <Button disabled={view.busy} onclick={() => session.cancelDelete()}>{$tr("common.cancel")}</Button>
    <Button variant="danger" disabled={view.busy} onclick={() => void session.confirmDeleteAll()}>{$tr("settings.smart.delete")}</Button>
  </div>
</dialog>

<style>
  .body { display: grid; gap: var(--space-3); justify-items: start; }
  .body p { margin: 0; }
  .block { display: grid; gap: var(--space-2); justify-items: start; inline-size: 100%; }
  /* Navn og valg på én linje; valget brytes ned først når det ikke er plass. */
  .line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-1) var(--space-4); inline-size: 100%; }
  .lbl { font-weight: var(--fw-semibold); }
  .muted { color: var(--c-text-muted); font-size: var(--fs-sm); }
  .row { display: flex; gap: var(--space-2); flex-wrap: wrap; }
  .field { inline-size: 100%; max-inline-size: 28rem; min-block-size: var(--target-min); padding: var(--space-2) var(--space-3); color: var(--c-text); background: var(--c-surface); border: var(--border-width) solid var(--c-border-strong); border-radius: var(--radius-sm); font: inherit; }
  .field:focus-visible { outline: var(--focus-width) solid var(--c-focus); outline-offset: var(--focus-offset); }
</style>
