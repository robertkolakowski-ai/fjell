<!-- Kortmodus (UX-4, PLAN-UX-I18N 3.5; scene i V2 del 3): hele arbeidsflaten er mørk scene (--c-stage*), ett kort om gangen,
     knapper alltid til stede, hurtigtaster (6.4), valgfri mus-dra. Kortet glir 24 px ut og toner i beslutningsretningen (spøkelseskopi, bare pynt:
     tilstanden byttes straks), neste kort skaleres inn fra 0.98.
     Tastene er bare aktive når kortområdet har fokus (Ctrl+Z og F1 gjelder hele skjermen). Skjermleser: handlingene er
     vanlige knapper med aria-keyshortcuts, resultatet annonseres i live-region, dra-overlegget er aria-hidden. -->
<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import type { CoreBridge } from "../bridge/core-bridge";
  import type { Card, KindCode } from "../bridge/types";
  import { useBridge } from "../context";
  import { Badge, Banner, Button, CloudWarning, Icon, LiveRegion } from "../lib";
  import Thumb from "../lib/components/Thumb.svelte";
  import { fmt, tr as tx } from "../lib/i18n";
  import { formatHash, navigate } from "../router";
  import { cloudFromError, loadCloud } from "./cloud";
  import { CardsSession } from "./cardsFlow";
  import {
    ariaKeys, CARD_KEYS, cardKey, dragIntent, initialCards, trashedBytes, type CardAction, type CardsState,
  } from "./cardsState";
  import { cardReason, loadRuleNames, type RuleNames } from "./reason";
  import { PROTECTED_ACK } from "./protectAck";
  import CardExplain from "./CardExplain.svelte";

  interface Props {
    bridge?: CoreBridge;
    kind?: KindCode | null;
  }
  let { bridge, kind = null }: Props = $props();
  // svelte-ignore state_referenced_locally
  const b = useBridge(bridge);
  // svelte-ignore state_referenced_locally
  const session = new CardsSession(b, kind, (s) => (view = s));

  let view: CardsState = $state(initialCards);
  let helpOpen = $state(false);
  let ruleNames: RuleNames = $state(new Map());
  /** Skysynket bibliotek (leverandørkode): papirkurv er sperret synlig, med forklaring. */
  let cloud: string | null = $state(null);
  /** Papirkurv-tast/knapp/dra opp er trykket i sperret tilstand: forklaring vises og annonseres. */
  let blockedShown = $state(false);
  let blockedSeq = $state(0);
  let help: HTMLDialogElement | undefined = $state();
  let protDialog: HTMLDialogElement | undefined = $state();
  let deck: HTMLElement | undefined = $state();
  let summary: HTMLElement | undefined = $state();
  interface Drag { x: number; y: number; t: number; dx: number; dy: number }
  let drag = $state<Drag | null>(null);

  const top = $derived(view.queue[0]);
  const left = $derived(view.queue.length);
  const total = $derived(view.queue.length + view.history.length);
  /** Plass i bunken («3 av 24»): ferdig behandlede + dette kortet. Hopp over flytter kortet bakerst og endrer ikke tallet. */
  const pos = $derived(Math.min(total, view.history.length + 1));
  const frac = $derived(total > 0 ? (view.phase === "deckEmpty" ? 1 : view.history.length / total) : 0);
  /** Størrelsen på det som ble flyttet i økten. Aldri kalt «frigjort»: plassen frigjøres først når papirkurven tømmes. */
  const movedBytes = $derived(trashedBytes(view));
  /** Kortet som er på vei ut (bare pynt, aria-hidden): tilstanden er allerede byttet. */
  let leaving: { asset: number; action: CardAction; seq: number } | null = $state(null);
  let leaveSeq = 0;
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;
  const intent = $derived.by(() => {
    const d = drag;
    return d ? dragIntent(d.dx, d.dy, deck?.clientWidth ?? 1, deck?.clientHeight ?? 1) : null;
  });
  const hintAction = $derived.by(() => {
    const d = drag;
    if (!d) return null;
    return Math.abs(d.dx) >= Math.abs(d.dy) ? (d.dx < 0 ? "keep" : "skip") : d.dy < 0 ? "trash" : null;
  });
  // Lik melding to ganger på rad (to «Hoppet over» med samme antall igjen) må bli et nytt innhold: veksle et usynlig tegn.
  const live = $derived.by(() => {
    if (blockedShown) return $tx("cloud.key.blocked") + (blockedSeq % 2 ? " " : "");
    if (!view.live) return "";
    const k = view.live.kind;
    const text = k === "undone" ? $tx("a11y.live.undone") : $tx(`a11y.live.${k}`, { left });
    return text + (view.live.seq % 2 ? " " : "");
  });

  const act = (a: CardAction, confirmed: string[] = []): void => {
    if (a === "trash" && !top) return;
    if (a === "trash" && cloud) { blockedShown = true; blockedSeq++; return; } // sperret: gjør ingenting, men forklarer
    blockedShown = false;
    if (top && (a !== "skip" || left > 1)) {
      leaving = { asset: top.asset, action: a, seq: ++leaveSeq };
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => { leaving = null; }, 300);
    }
    void session.act(a, confirmed);
  };
  const undo = (): void => { blockedShown = false; void session.undo(); };
  // Skallet kan nekte papirkurv selv om UI ikke visste at mappen er skysynket: sperr da også her.
  $effect(() => { cloud = cloudFromError(view.error) ?? cloud; });
  const label = (c: Card): string =>
    `${$tx("cards.photo.alt", { n: total - left + 1, total })}. ${fmt.bytes(c.bytes)}. ${cardReason(c, ruleNames)}.`;

  function onKey(e: KeyboardEvent, scoped: boolean): void {
    const el = e.target as HTMLElement;
    const id = cardKey({
      key: e.key, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
      inTextField: !!el.closest("input, textarea, select"), onButton: !!el.closest("button"),
    });
    if (!id) return;
    // Piler, Delete og Mellomrom bare med fokus i kortområdet; Ctrl+Z og F1 overalt.
    if (id !== "undo" && id !== "help" && !scoped) return;
    e.preventDefault();
    if (id === "keep" || id === "trash" || id === "skip") act(id);
    else if (id === "zoom") session.send({ type: "toggleZoom" });
    else if (id === "undo") undo();
    else helpOpen = true;
  }
  const windowKey = (e: KeyboardEvent): void => {
    if (deck?.contains(e.target as Node)) return; // håndteres av kortområdet
    if (helpOpen) return;
    onKey(e, false);
  };

  // Dra med mus/penn/touch er valgfritt; knapper og taster gjør det samme.
  function down(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest("button") || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, dy: 0 };
  }
  function move(e: PointerEvent): void {
    if (drag) drag = { ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y };
  }
  function up(e: PointerEvent): void {
    if (!drag) return;
    const speed = Math.hypot(drag.dx, drag.dy) / Math.max(1, e.timeStamp - drag.t);
    const a = dragIntent(drag.dx, drag.dy, deck?.clientWidth ?? 1, deck?.clientHeight ?? 1, speed);
    drag = null;
    if (a) act(a);
  }

  // Hjelpedialogen styres av tilstand (Esc går tilbake via onclose).
  $effect(() => {
    if (!help) return;
    if (helpOpen && !help.open) help.showModal();
    else if (!helpOpen && help.open) help.close();
  });
  // Beskyttet bilde: kjernen ber om bekreftelse før papirkurv. Kortet ligger tilbake øverst, og ingenting er flyttet.
  $effect(() => {
    if (!protDialog) return;
    if (view.askProtected && !protDialog.open) protDialog.showModal();
    else if (!view.askProtected && protDialog.open) protDialog.close();
  });
  // Tom bunke: knappene forsvinner, så fokus går til oppsummeringen (ellers mistes fokus).
  $effect(() => {
    if (view.phase === "deckEmpty") void tick().then(() => summary?.focus());
  });
  onMount(() => {
    void session.load();
    void loadCloud(b).then((c) => { if (c) cloud = c; });
    void loadRuleNames(b).then((n) => { ruleNames = n; });
  });
  onDestroy(() => { session.dispose(); clearTimeout(leaveTimer); });

  const keyName = (id: string): string => (id === "zoom" ? $tx("cards.key.space") : (CARD_KEYS.find((k) => k.id === id)?.label ?? id));
  const keyAction = (id: string): string =>
    ({ keep: $tx("cards.keep"), trash: $tx("cards.trash"), skip: $tx("cards.skip"), zoom: $tx("common.zoom"),
       undo: $tx("common.undo"), help: $tx("common.shortcuts") })[id] ?? id;
</script>

<svelte:window onkeydown={windowKey} />

<section class="cards">
  <div class="progress" aria-hidden="true"><span class="fill" style:transform={`scaleX(${frac})`}></span></div>
  <header class="head">
    <a class="back" href={formatHash({ name: "home" })}>{$tx("common.back")}</a>
    <h1 tabindex="-1">{$tx("cards.title")}</h1>
    {#if top && view.phase === "card"}
      <p class="of" aria-hidden="true">{$tx("scene.cards.progress", { n: pos, total })}</p>
      <p class="muted count" aria-hidden="true">{$tx("cards.remaining", { count: left })}</p>
    {/if}
  </header>
  {#if cloud}<CloudWarning provider={cloud} />{/if}
  <LiveRegion message={live} />

  {#if view.phase === "loading"}
    <p role="status" class="status">{$tx("cards.loading")}</p>
  {:else if view.phase === "error"}
    <Banner tone="danger" role="alert">
      <p>{$tx("cards.error.body")}</p>
      {#snippet actions()}<Button onclick={() => void session.load()}>{$tx("common.retry")}</Button>{/snippet}
    </Banner>
  {:else if view.phase === "deckEmpty"}
    <div class="end" bind:this={summary} tabindex="-1">
      <h2>{$tx("cards.empty.title")}</h2>
      {#if view.history.length > 0}
        {#if movedBytes > 0}<p class="moved">{$tx("cards.end.size", { size: fmt.bytes(movedBytes) })}</p>{/if}
        <p>{$tx("cards.summary", { trashed: view.trashed, kept: fmt.number(view.kept) })}</p>
        {#if movedBytes > 0}<p>{$tx("trash.freed.note")}</p>{/if}
      {:else}
        <p>{$tx("cards.end.nothing")}</p>
      {/if}
    </div>
    <div class="endact">
      {#if movedBytes > 0}
        <Button variant="primary" onStage onclick={() => navigate({ name: "trash" })}>{$tx("cards.end.trash")}</Button>
      {/if}
      <Button variant={movedBytes > 0 ? "secondary" : "primary"} onStage onclick={() => navigate({ name: "home" })}>{$tx("cards.end.home")}</Button>
      {#if view.history.length > 0}
        <Button variant="quiet" onStage onclick={undo} ariaKeyshortcuts={ariaKeys("undo")}>{$tx("cards.undo.last")}</Button>
      {/if}
    </div>
  {:else if top}
    {#if view.error}<Banner tone="danger" role="alert"><p>{$tx(cloudFromError(view.error) ? "cloud.error.blocked" : "review.error.body")}</p></Banner>{/if}
    {#if blockedShown}<Banner tone="warn" role="group"><p class="note">{$tx("cloud.key.blocked")}</p></Banner>{/if}

    <div class="cq"><div class="work">
      <p class="sr-only">{$tx("a11y.keys.focusmode")}</p>

      <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
      <div class="deck" class:zoom={view.zoom} role="group" tabindex="0" bind:this={deck}
        aria-label={label(top)} aria-keyshortcuts="ArrowLeft ArrowUp ArrowRight Delete Space"
        onkeydown={(e) => onKey(e, true)} onpointerdown={down} onpointermove={move} onpointerup={up}
        onpointercancel={() => (drag = null)} ondblclick={() => session.send({ type: "toggleZoom" })}>
        {#if leaving}
          {#key leaving.seq}
            <div class="ghost" data-dir={leaving.action} aria-hidden="true"><span class="ph"><Thumb id={leaving.asset} fit="contain" /></span></div>
          {/key}
        {/if}
        {#key top.id}
          <div class="card front" style:transform={drag ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined}>
            <span class="ph" aria-hidden="true"><Thumb id={top.asset} fit="contain" /></span>
            {#if hintAction}
              <span class="overlay" class:on={intent !== null} aria-hidden="true">
                {hintAction === "keep" ? "✓ " + $tx("cards.overlay.keep") : hintAction === "trash" ? "✕ " + $tx("cards.overlay.trash") : "→ " + $tx("cards.overlay.skip")}
              </span>
            {/if}
          </div>
        {/key}
      </div>

      <div class="caption">
        <Badge label={cardReason(top, ruleNames)} />
        <span class="size">{fmt.bytes(top.bytes)}</span>
      </div>
      {#if top.kind === "series" || top.kind === "rule" || top.reason === "Blurry" || (top.reason === "VisualDuplicate" && top.keeper !== null)}
        <div class="explainwrap"><CardExplain reason={top.reason} detail={top.detail} confidence={top.confidence} {ruleNames}
          asset={top.asset} peer={top.keeper ?? undefined} onStage /></div>
      {/if}

      <div class="actions">
        <Button variant="ok" onStage ariaLabel={$tx("cards.keep")} onclick={() => act("keep")} ariaKeyshortcuts={ariaKeys("keep")}><span class="big"><Icon name="check" />{$tx("cards.keep")}<kbd aria-hidden="true">←</kbd></span></Button>
        <Button variant="danger" onStage ariaLabel={$tx("cards.trash")} onclick={() => act("trash")} ariaKeyshortcuts={ariaKeys("trash")} ariaDisabled={!!cloud} ariaDescribedby="cloud-why"><span class="big"><Icon name="trash" />{$tx("cards.trash")}<kbd aria-hidden="true">↑</kbd></span></Button>
        <Button onStage ariaLabel={$tx("cards.skip")} onclick={() => act("skip")} disabled={left < 2} ariaKeyshortcuts={ariaKeys("skip")}><span class="big"><Icon name="chevron" />{$tx("cards.skip")}<kbd aria-hidden="true">→</kbd></span></Button>
      </div>
      <div class="quiet">
        <Button variant="quiet" size="sm" onStage onclick={() => session.send({ type: "toggleZoom" })} ariaKeyshortcuts={ariaKeys("zoom")}><span class="small"><Icon name="zoom" />{$tx("common.zoom")}</span></Button>
        <Button variant="quiet" size="sm" onStage onclick={undo} disabled={view.history.length === 0} ariaKeyshortcuts={ariaKeys("undo")}><span class="small"><Icon name="undo" />{$tx("common.undo")}</span></Button>
        <Button variant="quiet" size="sm" onStage onclick={() => (helpOpen = true)} ariaKeyshortcuts={ariaKeys("help")}><span class="small"><Icon name="keyboard" />{$tx("common.shortcuts")}</span></Button>
      </div>
      <p class="hint">{$tx("cards.drag.hint")}</p>
    </div></div>
  {/if}

  <dialog bind:this={protDialog} aria-labelledby="cd-pt" onclose={() => session.send({ type: "dismissAsk" })}>
    <h2 id="cd-pt">{$tx("series.ack.title")}</h2>
    <p>{$tx("series.ack.body")}</p>
    <div class="dlg-actions">
      <Button onclick={() => session.send({ type: "dismissAsk" })}>{$tx("series.ack.cancel")}</Button>
      <Button variant="danger" onclick={() => { session.send({ type: "dismissAsk" }); act("trash", [PROTECTED_ACK]); }}>{$tx("series.ack.go")}</Button>
    </div>
  </dialog>

  <dialog bind:this={help} aria-labelledby="cd-ht" onclose={() => (helpOpen = false)}>
    <h2 id="cd-ht">{$tx("cards.help.title")}</h2>
    <table>
      <tbody>
        {#each CARD_KEYS as k (k.id)}
          <tr><th scope="row"><kbd>{keyName(k.id)}</kbd></th><td>{keyAction(k.id)}</td></tr>
        {/each}
      </tbody>
    </table>
    <p class="muted">{$tx("a11y.keys.focusmode")}</p>
    <div class="dlg-actions"><Button onclick={() => (helpOpen = false)}>{$tx("common.close")}</Button></div>
  </dialog>
</section>

<style>
  /* Scenen: hele arbeidsflaten er mørk og nøytral i lys og mørk modus (V2 2.1). Negative marger tar ut skallets padding (App.svelte main). */
  .cards {
    position: relative; display: flex; flex-direction: column; min-block-size: 80vh;
    margin-inline: calc(-1 * var(--gutter)); margin-block: calc(-1 * var(--space-5)) calc(-1 * var(--space-6));
    padding: 0 var(--gutter) var(--space-5);
    background: var(--c-stage); color: var(--c-stage-text);
  }
  @media (min-width: 56.25rem) { .cards { margin-block-start: calc(-1 * var(--space-6)); min-block-size: 100vh; } }
  .cards :global(:focus-visible) { outline-color: var(--c-stage-focus); }
  .cards > :global(.banner) { inline-size: 100%; max-inline-size: 48rem; margin: 0 auto var(--space-3); }
  :global(.cards .banner p) { margin: 0; }
  .cq { container-type: inline-size; flex: 1; inline-size: 100%; }
  .muted { color: var(--c-stage-muted); }

  .progress { position: absolute; inset-block-start: 0; inset-inline: 0; block-size: 3px; background: var(--c-stage-border); }
  .fill { display: block; inline-size: 100%; block-size: 100%; background: var(--c-stage-focus); transform-origin: left center; transition: transform var(--dur-3) var(--ease-out); }
  .head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-4); padding-block: var(--space-4) var(--space-2); }
  .head h1 { margin: 0; font-size: var(--fs-lg); font-weight: var(--fw-semibold); line-height: var(--lh-heading); }
  .head h1:focus { outline: none; }
  .back { position: relative; z-index: 1; display: inline-flex; align-items: center; min-block-size: var(--target-min); margin-block: calc(-1 * var(--space-2)); padding-inline-end: var(--space-3); color: var(--c-stage-muted); font-size: var(--fs-sm); }
  .back:hover { color: var(--c-stage-text); }
  .of { margin: 0 0 0 auto; font-size: var(--fs-sm); font-weight: var(--fw-medium); font-variant-numeric: var(--num); }
  .count { margin: 0; font-size: var(--fs-sm); font-variant-numeric: var(--num); }
  .status { color: var(--c-stage-muted); }

  .end { margin: auto auto 0; text-align: center; }
  .end:focus { outline: none; }
  .end h2 { font-family: var(--font-display); margin-block: 0 var(--space-2); font-size: var(--fs-xl); }
  .end { max-inline-size: 36rem; }
  .end p { margin: var(--space-2) 0 0; color: var(--c-stage-muted); }
  .end .moved { margin-block: var(--space-3); font-family: var(--font-display); font-size: var(--fs-2xl); font-weight: var(--fw-semibold); line-height: var(--lh-tight); color: var(--c-stage-text); font-variant-numeric: var(--num-display); }
  .endact { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-3); margin-block: var(--space-5) auto; }

  .work { display: flex; flex-direction: column; align-items: center; gap: var(--space-3); inline-size: 100%; max-inline-size: 64rem; min-inline-size: 0; margin-inline: auto; }
  .deck { position: relative; inline-size: 100%; touch-action: none; cursor: grab; }
  .front { position: relative; animation: card-in var(--dur-3) var(--ease-out) both; }
  /* Bildet ligger rett på scenen: ingen ramme, ingen avrunding, ingen kontur (V2 2.4). */
  .ph { display: block; position: relative; overflow: hidden; block-size: clamp(14rem, 56vh, 36rem); background: var(--c-stage); --c-well: var(--c-stage); --photo-outline: none; --c-text-muted: var(--c-stage-muted); }
  .ph :global(.thumb) { border-radius: 0; }
  /* Smal: skallets topp står over scenen. Har kortet en forklaring, blir bildet lavere, så forklaring og knapper får plass i samme vindu. */
  @media (max-width: 56.1875rem) {
    .ph { block-size: clamp(10rem, min(56vh, 100svh - 22rem), 36rem); }
    .work:has(.explainwrap) .ph { block-size: clamp(10rem, 100svh - 29rem, 36rem); }
  }
  .work .deck.zoom .ph { block-size: min(70vh, 52rem); }
  .ghost { position: absolute; inset: 0; z-index: 1; pointer-events: none; animation-duration: var(--dur-3); animation-timing-function: var(--ease-in); animation-fill-mode: both; }
  .ghost[data-dir="keep"] { animation-name: out-left; }
  .ghost[data-dir="trash"] { animation-name: out-up; }
  .ghost[data-dir="skip"] { animation-name: out-right; }
  @keyframes card-in { from { opacity: 0.6; transform: scale(0.98); } to { opacity: 1; transform: none; } }
  @keyframes out-left { to { opacity: 0; transform: translateX(-24px); } }
  @keyframes out-up { to { opacity: 0; transform: translateY(-24px); } }
  @keyframes out-right { to { opacity: 0; transform: translateX(24px); } }
  .overlay { position: absolute; inset-block-start: var(--space-3); inset-inline-start: var(--space-3); padding: var(--space-2) var(--space-3); border: 3px dashed var(--c-stage-muted); border-radius: var(--radius-md); background: var(--c-stage); color: var(--c-stage-text); font-weight: var(--fw-semibold); }
  .overlay.on { border-style: solid; border-color: var(--c-stage-focus); }

  .caption { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-2) var(--space-3); max-inline-size: 100%; --c-badge-bg: transparent; --c-badge-text: var(--c-stage-text); --c-border: var(--c-stage-muted); }
  .caption :global(.badge) { max-inline-size: 100%; }
  .caption :global(.badge .txt) { white-space: normal; overflow-wrap: anywhere; }
  .size { color: var(--c-stage-muted); font-size: var(--fs-sm); font-variant-numeric: var(--num); }
  .explainwrap { inline-size: 100%; max-inline-size: 40rem; --c-text: var(--c-stage-text); --c-text-muted: var(--c-stage-muted); color: var(--c-stage-text); }

  /* Beslutningsknappene blir stående ved nedre vinduskant når kortet er høyere enn vinduet, så de alltid kan nås uten å rulle. */
  .actions {
    position: sticky; inset-block-end: 0; z-index: 2; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-3);
    inline-size: 100%; max-inline-size: 40rem; padding-block: var(--space-2); background: var(--c-stage);
  }
  /* Fokus i forklaringen skal ikke havne bak knapperaden (WCAG 2.4.11). */
  .explainwrap :global(:is(button, a, summary, img)) { scroll-margin-block-end: 8rem; }
  .actions :global(.btn) { min-block-size: 3.5rem; font-size: var(--fs-lg); }
  .big, .small { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--space-1) var(--space-2); }
  .big :global(.icon) { inline-size: 1.375rem; block-size: 1.375rem; }
  .small :global(.icon) { inline-size: 1.125rem; block-size: 1.125rem; }
  .cards .big kbd { font: inherit; font-size: var(--fs-xs); font-weight: var(--fw-regular); padding: 0 var(--space-1); border: var(--border-width) solid currentColor; border-radius: var(--radius-xs); color: var(--c-stage-muted); }
  .quiet { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
  .hint { margin: 0; color: var(--c-stage-muted); font-size: var(--fs-sm); text-align: center; }
  @container (max-width: 30rem) { .big kbd { display: none; } .hint { display: none; } .actions { gap: var(--space-2); } .actions :global(.btn) { padding-inline: var(--space-2); font-size: var(--fs-md); } }
  @media (forced-colors: active) {
    .fill { background: Highlight; }
    .progress { background: GrayText; }
    .overlay, .overlay.on { border-color: CanvasText; }
  }
  dialog { max-inline-size: min(32rem, calc(100vw - 2rem)); padding: var(--space-5); border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-lg); background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow-pop); }
  dialog::backdrop { background: var(--c-scrim); }
  dialog h2 { margin-block-start: 0; }
  dialog .muted { color: var(--c-text-muted); }
  table { border-collapse: collapse; inline-size: 100%; }
  th, td { padding: var(--space-2) var(--space-3); text-align: start; border-block-end: var(--border-width) solid var(--c-border); }
  dialog kbd { font: inherit; font-weight: var(--fw-semibold); padding: 0 var(--space-2); border: var(--border-width) solid var(--c-border-strong); border-radius: var(--radius-sm); }
  .dlg-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-3); margin-block-start: var(--space-3); }
</style>
