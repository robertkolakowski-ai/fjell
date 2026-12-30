<!-- Gjennomgang (UX-3, PLAN-UX-I18N 3.3): rutenett (uskarpe, skjermbilder) eller grupperader (duplikater), fast bunnlinje
     «Flytt N til papirkurv (X)», bekreftelsesark ved ≥ 50, Angre etter commit. Tilstand i reviewState.ts.
     Taster: Mellomrom/Enter velger (knapper), Shift+klikk område, Ctrl+A velg alle, Delete = bunnlinjeknappen; alle bare med fokus i listen. -->
<script lang="ts">
  import { onDestroy, onMount, untrack } from "svelte";
  import type { CoreBridge } from "../bridge/core-bridge";
  import { groupCards } from "../bridge/groups";
  import { GROUPED_KINDS, KIND_CODES, type BridgeError, type KindSummary, type Card, type KindCode } from "../bridge/types";
  import { useBridge } from "../context";
  import { Badge, BottomBar, Banner, Button, CategoryTabs, Card as UiCard, CloudWarning, LiveRegion, PageHeader, PhotoTile, SegmentedControl, ThumbMosaic } from "../lib";
  import Thumb from "../lib/components/Thumb.svelte";
  import { fmt, tr, type TFunction } from "../lib/i18n";
  import { formatHash } from "../router";
  import { cloudFromError, loadCloud } from "./cloud";
  import {
    initialReview, isProtected, PAGE_SIZE, reduceReview, summarize, type ReviewEvent, type ReviewState,
  } from "./reviewState";
  import { cardReason, loadRuleNames, type RuleNames } from "./reason";
  import { PROTECTED_ACK } from "./protectAck";
  import { loadCovers, type Covers } from "./covers";

  interface Props {
    bridge?: CoreBridge;
    kind?: KindCode | null;
  }
  let { bridge, kind }: Props = $props();
  // svelte-ignore state_referenced_locally
  const b = useBridge(bridge);

  const catKey = {
    exact_dup: "home.cat.exact_dup", visual_dup: "home.cat.visual_dup",
    blurry: "home.cat.blurry", screenshot: "home.cat.screenshot", series: "home.cat.series", rule: "home.cat.rule",
  } as const satisfies Record<KindCode, string>;
  /** Hjelpetekst per forslagstype som trenger en forklaring ut over kategorinavnet. */
  const helpKey = { series: "review.kind.series.help", rule: "review.kind.rule.help" } as const;
  let ruleNames: RuleNames = $state(new Map());

  let view: ReviewState = $state(initialReview);
  let days = $state(30);
  /** Antall og størrelse per kategori til oversikten (fra samme getState som fra før). */
  let perKind: KindSummary[] | null = $state(null);
  /** Skysynket bibliotek (leverandørkode): papirkurv er sperret synlig, med forklaring. */
  let cloud: string | null = $state(null);
  let keyNote = $state(false);
  /** Forsidebilder per kategori til oversikten. */
  let covers: Covers = $state({});
  /** Flisstørrelse i rutenettet. Lagres lokalt (bare et utseendevalg). */
  type TileSize = "s" | "m" | "l";
  const SIZE_KEY = "fjell.review.size";
  const readSize = (): TileSize => {
    try { const v = localStorage.getItem(SIZE_KEY); if (v === "s" || v === "m" || v === "l") return v; } catch { /* ingen lagring */ }
    return "m";
  };
  let size: TileSize = $state(readSize());
  function setSize(v: string): void {
    size = v as TileSize;
    try { localStorage.setItem(SIZE_KEY, size); } catch { /* ignorer */ }
  }
  const sizeOptions = $derived([{ value: "s", label: $tr("review2.size.s") }, { value: "m", label: $tr("review2.size.m") }, { value: "l", label: $tr("review2.size.l") }]);
  let dialog: HTMLDialogElement | undefined = $state();
  let protDialog: HTMLDialogElement | undefined = $state();
  let sentinel: HTMLElement | undefined = $state();
  let shift = false;
  let gone = false;
  let observer: IntersectionObserver | undefined;

  const grouped = $derived(kind !== null && kind !== undefined && GROUPED_KINDS.includes(kind));
  const free = $derived(view.items.filter((c) => !isProtected(c)));
  const prot = $derived(view.items.filter(isProtected));
  const rows = $derived(grouped ? groupCards(free) : []);
  const sum = $derived(summarize(view.items, view.selected));
  const busy = $derived(view.phase === "committing");

  function send(e: ReviewEvent): void {
    keyNote = false;
    view = reduceReview(view, e);
  }
  async function loadPage(append: boolean): Promise<void> {
    if (!kind) return;
    try {
      const page = await b.listCards(kind, PAGE_SIZE, append ? view.next : null);
      if (!gone) send({ type: "loaded", cards: page.cards, next: page.next, append });
    } catch (e) {
      if (!gone) send({ type: "failed", error: e as BridgeError });
    }
  }
  function reload(): void {
    send({ type: "reload" });
    void loadPage(false);
  }
  async function run(): Promise<void> {
    if (view.phase !== "committing") return;
    const ids = view.items.filter((c) => view.selected.has(c.id) && !isProtected(c)).map((c) => c.id);
    try {
      send({ type: "committed", batch: await b.decide(ids, "trash", view.protectedOk ? [PROTECTED_ACK] : []) });
    } catch (e) {
      send({ type: "commitFailed", error: e as BridgeError });
      cloud = cloudFromError(e as BridgeError) ?? cloud;
    }
  }
  function request(): void {
    if (cloud) { keyNote = true; return; } // sperret: gjør ingenting, men forklarer
    send({ type: "requestCommit" });
    void run();
  }
  function confirm(): void {
    if (cloud) return;
    send({ type: "confirmCommit" });
    void run();
  }
  async function undo(): Promise<void> {
    try { await b.undo(); } catch { /* ingenting å angre: last på nytt uansett */ }
    reload();
  }

  // Dialogen styres av tilstand. Esc (cancel/close) går tilbake via onclose.
  $effect(() => {
    if (!dialog) return;
    if (view.confirming && !dialog.open) dialog.showModal();
    else if (!view.confirming && dialog.open) dialog.close();
  });
  // Beskyttede bilder: kjernen ber om bekreftelse (`protected_by_scope`) før noe flyttes. Ingenting er flyttet før brukeren sier ja.
  $effect(() => {
    if (!protDialog) return;
    if (view.askProtected && !protDialog.open) protDialog.showModal();
    else if (!view.askProtected && protDialog.open) protDialog.close();
  });
  // Infinite list: neste side når bunnen synes. Uten IntersectionObserver (test/gamle visninger) hentes resten med én gang.
  $effect(() => {
    observer?.disconnect();
    if (!sentinel || view.next === null || view.phase === "loading") return;
    if (typeof IntersectionObserver === "undefined") { void loadPage(true); return; }
    observer = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) void loadPage(true); });
    observer.observe(sentinel);
  });
  // Kategorivalg i oversikten bytter bare rute-parameteren (komponenten gjenbrukes): last den nye kategorien.
  // svelte-ignore state_referenced_locally
  let shownKind = kind;
  $effect(() => {
    const k = kind;
    untrack(() => { if (k !== shownKind) { shownKind = k; if (k) reload(); } });
  });
  onMount(() => {
    b.getState().then((s) => { if (!gone) { days = s.trashDays; cloud = s.cloudSync || null; perKind = s.perKind; void loadCovers(b, s.perKind, 3).then((c) => { if (!gone) covers = c; }); } }).catch(() => undefined);
    void loadPage(false);
    void loadRuleNames(b).then((n) => { if (!gone) ruleNames = n; });
  });
  onDestroy(() => { gone = true; observer?.disconnect(); });

  function keydown(e: KeyboardEvent): void {
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select") || e.altKey || e.metaKey) return;
    if (e.ctrlKey && e.key.toLowerCase() === "a") { e.preventDefault(); send({ type: "selectAll" }); }
    else if (e.key === "Delete" && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); request(); }
  }
  const order = $derived(free.map((c) => c.id));
  function pick(id: number): void {
    send(shift ? { type: "range", id, order } : { type: "toggle", id });
    shift = false;
  }

  function badges(c: Card, _t: TFunction): { label: string; tone?: "warn" }[] {
    return [{ label: cardReason(c, ruleNames) }];
  }
  const statOf = (k: KindCode): KindSummary | undefined => perKind?.find((x) => x.kind === k);
  const nameOf = (c: Card, i: number, total: number, t: TFunction): string =>
    t("review.photo.name", { n: i + 1, total, size: fmt.bytes(c.bytes) }) + ` ${badges(c, t)[0].label}.`;
</script>

<section class="review">
  <PageHeader title={$tr("review.title")} sub={kind ? $tr(catKey[kind]) : undefined} back={{ href: formatHash({ name: "home" }), label: $tr("review.back") }} />
  {#if kind}<CategoryTabs current={kind} stats={perKind} />{/if}
  {#if cloud}<CloudWarning provider={cloud} />{/if}

  {#if !kind}
    <ul class="cats">
      {#each KIND_CODES as k (k)}
        {@const st = statOf(k)}
        <li>
          <a class="cat" href={formatHash({ name: "review", kind: k })}>
            {#if st && st.count > 0}<ThumbMosaic ids={covers[k] ?? []} total={st.count} variant="stack" />
            {:else}<span class="nostack" aria-hidden="true"></span>{/if}
            <span class="name">{$tr(catKey[k])}</span>
            <span class="amount">{st ? fmt.bytes(st.bytes) : "\u2013"}</span>
            <span class="muted count">{st ? (st.count > 0 ? $tr("common.count.photos", { count: st.count }) : $tr("review2.cat.empty")) : ""}</span>
          </a>
        </li>
      {/each}
    </ul>
  {:else if view.phase === "loading"}
    <p role="status">{$tr("common.loading")}</p>
  {:else if view.phase === "error" && view.items.length === 0}
    <Banner tone="danger" role="alert">
      <p>{$tr("review.error.body")}</p>
      {#snippet actions()}<Button onclick={reload}>{$tr("common.retry")}</Button>{/snippet}
    </Banner>
  {:else if view.phase === "empty" || (view.items.length === 0 && view.phase !== "committed")}
    <UiCard>
      <h2 class="empty">{$tr("review.empty.title")}</h2>
      <p class="muted">{$tr("review.empty.body")}</p>
    </UiCard>
  {:else}
    {#if view.error}<Banner tone="danger" role="alert"><p>{$tr(cloudFromError(view.error) ? "cloud.error.blocked" : "review.error.body")}</p></Banner>{/if}
    {#if keyNote}<Banner tone="warn" role="group"><p class="note">{$tr("cloud.key.blocked")}</p></Banner>{/if}
    <LiveRegion message={keyNote ? $tr("cloud.key.blocked") : ""} />
    {#if kind === "series" || kind === "rule"}<p class="muted lead">{$tr(helpKey[kind])}</p>
    {:else if grouped}<p class="muted lead">{$tr(kind === "exact_dup" ? "group.exact.note" : "group.visual.note")}</p>{/if}

    {#if !grouped}
      <div class="tools">
        <span id="rv-size" class="eyebrow">{$tr("review2.size.label")}</span>
        <SegmentedControl options={sizeOptions} value={size} onchange={setSize} ariaLabelledby="rv-size" name="rv-size" />
      </div>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div class="list" data-size={size} role="group" aria-label={$tr("review.title")} onkeydown={keydown} onclickcapture={(e) => (shift = e.shiftKey)}>
      {#if grouped}
        <ul class="rows">
          {#each rows as g (g.id)}
            {@const ids = g.cards.map((c) => c.id)}
            {@const on = ids.every((id) => view.selected.has(id))}
            <li class="row" class:on>
              <button type="button" class="pick" aria-pressed={on} disabled={busy}
                aria-label="{$tr('review.group.row', { count: g.cards.length })}, {fmt.bytes(g.bytes)}, {$tr('review.group.best')}{g.cards.some((c) => c.reason === 'ClosedEyes') ? `, ${$tr('reason.closed_eyes')}` : ''}"
                onclick={() => send({ type: "toggleMany", ids })}>
                <span class="thumbs" aria-hidden="true">
                  {#each g.cards.slice(0, 3) as c, n (c.id)}<span class="thumb" style:--n={n}><Thumb id={c.asset} size="sm" /></span>{/each}
                </span>
                <span class="info">
                  <span class="cnt">{$tr("review.group.row", { count: g.cards.length })}</span>
                  <span class="muted size">{fmt.bytes(g.bytes)}</span>
                  <span class="best"><Badge label={$tr("review.group.best")} /></span>
                  {#if g.cards.some((c) => c.reason === "ClosedEyes")}<span class="best"><Badge tone="warn" label={$tr("reason.closed_eyes")} /></span>{/if}
                </span>
                <span class="mark" aria-hidden="true">{on ? "✓" : ""}</span>
              </button>
              {#if kind === "series"}
                <a class="open" href={formatHash({ name: "series", id: g.id })}>{$tr("review.series.open")}</a>
              {:else}
                <a class="open" href={formatHash({ name: "group", id: g.id })}>{$tr("group.title")}</a>
              {/if}
            </li>
          {/each}
        </ul>
      {:else}
        <ul class="grid dense">
          {#each free as c, i (c.id)}
            <li>
              <PhotoTile label={nameOf(c, i, free.length, $tr) + (view.selected.has(c.id) ? ` ${$tr("review.select.state.on")}.` : "")}
                thumbId={c.asset} selected={view.selected.has(c.id)} disabled={busy} badges={badges(c, $tr)} dense onToggle={() => pick(c.id)} />
            </li>
          {/each}
        </ul>
      {/if}

      {#if prot.length > 0}
        <h2>{$tr("review.protected.title")}</h2>
        <p class="muted">{$tr("review.protected.note")}</p>
        <ul class="grid dense">
          {#each prot as c, i (c.id)}
            <li><PhotoTile label={nameOf(c, i, prot.length, $tr)} thumbId={c.asset} disabled dense badges={badges(c, $tr)} /></li>
          {/each}
        </ul>
      {/if}
    </div>

    {#if view.next !== null}<p bind:this={sentinel} class="muted" role="status">{$tr("review.more")}</p>{/if}
    <BottomBar
      label={sum.count === 0 ? $tr("review.bar.none") : $tr("review.bar.trash", { count: sum.count, size: fmt.bytes(sum.bytes) })}
      announce={$tr("a11y.live.selected", { count: sum.count, size: fmt.bytes(sum.bytes) })}
      disabled={busy || (!cloud && sum.count === 0)} blocked={!!cloud} describedby="cloud-why" onclick={request} ariaLabel={$tr("review.title")}>
      {#snippet secondary()}
        <!-- Vedvarende live-region (finnes før teksten settes inn: Narrator/NVDA annonserer ellers ofte ikke). Uten role=status:
             BottomBar har allerede den ene status-regionen i linjen. -->
        <span class="live" aria-live="polite" aria-atomic="true">{#if busy}{$tr("review.committing")}{:else if view.phase === "committed"}{$tr("review.committed", { count: view.moved })}{/if}</span>
        {#if view.phase === "committed" && !busy}<Button onclick={undo}>{$tr("common.undo")}</Button>{/if}
        <Button onclick={() => send({ type: "selectAll" })} ariaKeyshortcuts="Control+A">{$tr("review.select.all")}</Button>
        <Button onclick={() => send({ type: "clear" })}>{$tr("review.select.none")}</Button>
      {/snippet}
    </BottomBar>
  {/if}

  <dialog bind:this={dialog} aria-labelledby="rv-ct" onclose={() => send({ type: "cancelConfirm" })}>
    <h2 id="rv-ct">{$tr("review.confirm.title")}</h2>
    <p>{$tr("review.confirm.preview", { count: sum.count, size: fmt.bytes(sum.bytes) })}</p>
    <p>{$tr("review.confirm.body", { days })}</p>
    <label class="ack">
      <input type="checkbox" checked={view.ack} onchange={(e) => send({ type: "setAck", value: e.currentTarget.checked })} />
      <span>{$tr("review.confirm.ack")}</span>
    </label>
    <div class="actions">
      <Button onclick={() => send({ type: "cancelConfirm" })}>{$tr("common.cancel")}</Button>
      <Button variant="primary" disabled={!view.ack} onclick={confirm}>{$tr("review.confirm.go")}</Button>
    </div>
  </dialog>
  <dialog bind:this={protDialog} aria-labelledby="rv-pt" onclose={() => send({ type: "cancelProtected" })}>
    <h2 id="rv-pt">{$tr("series.ack.title")}</h2>
    <p>{$tr("series.ack.body")}</p>
    <div class="actions">
      <Button onclick={() => send({ type: "cancelProtected" })}>{$tr("series.ack.cancel")}</Button>
      <Button variant="danger" onclick={() => { send({ type: "confirmProtected" }); void run(); }}>{$tr("series.ack.go")}</Button>
    </div>
  </dialog>
</section>

<style>
  .review { max-inline-size: var(--w-wide); }
  h2 { font-size: var(--fs-lg); margin-block: var(--space-5) var(--space-1); }
  h2.empty { margin-block-start: 0; }
  .muted { color: var(--c-text-muted); }
  .lead { margin-block: 0 var(--space-4); font-size: var(--fs-sm); max-inline-size: 62ch; }
  .note { margin: 0; }
  :global(.review .banner p) { margin: 0; }
  .live { align-self: center; }
  ul { list-style: none; margin: 0; padding: 0; }
  .cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--card-min)), 1fr)); gap: var(--space-4); }
  .cat { position: relative; display: flex; flex-direction: column; gap: var(--space-1); min-inline-size: 0; padding: var(--space-4); color: var(--c-text); text-decoration: none; background: var(--c-surface); border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-md); }
  .cat:hover { background: var(--c-surface-raised); border-color: var(--c-border-strong); }
  .cat :global(.mosaic), .nostack { margin-block-end: var(--space-3); min-block-size: 3.75rem; }
  .nostack { display: block; border-radius: var(--radius-sm); background: var(--c-well); }
  .name { font-weight: var(--fw-medium); }
  .amount { font-family: var(--font-display); font-size: var(--fs-2xl); font-weight: var(--fw-semibold); letter-spacing: var(--ls-tight); font-variant-numeric: var(--num-display); line-height: var(--lh-tight); }
  .count { font-size: var(--fs-sm); }
  .tools { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-block-end: var(--space-3); }
  .eyebrow { font-size: var(--fs-2xs); font-weight: var(--fw-semibold); letter-spacing: var(--ls-caps); text-transform: uppercase; color: var(--c-text-muted); }
  .list { --tile-w: 10rem; }
  .list[data-size="s"] { --tile-w: 6.5rem; }
  .list[data-size="l"] { --tile-w: 15rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--tile-w)), 1fr)); gap: var(--thumb-gap); margin-block-start: var(--space-3); }
  .rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr)); gap: var(--space-4); }
  .row { position: relative; display: flex; flex-direction: column; padding: var(--space-3); border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-lg); background: var(--c-surface); box-shadow: var(--shadow-card); }
  .row.on { border: 3px solid var(--c-selected); padding: calc(var(--space-3) - 2px); }
  .pick { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); min-block-size: var(--target-min); padding: 0; border: 0; background: none; color: var(--c-text); font: inherit; text-align: start; cursor: pointer; }
  .thumbs { display: flex; flex: none; padding-inline-end: var(--space-4); }
  .thumb { overflow: hidden; inline-size: 3.5rem; block-size: 2.75rem; margin-inline-end: calc(var(--space-4) * -1); border: 2px solid var(--c-surface); border-radius: var(--radius-sm); background: repeating-linear-gradient(45deg, var(--c-surface-sunken), var(--c-surface-sunken) 6px, var(--c-border) 6px, var(--c-border) 7px); }
  .info { display: flex; flex: 1 1 6rem; flex-direction: column; align-items: flex-start; gap: var(--space-1); min-inline-size: 0; }
  .cnt { font-weight: var(--fw-semibold); }
  .size { font-size: var(--fs-sm); font-variant-numeric: var(--num); }
  .mark { display: inline-grid; flex: none; place-items: center; inline-size: 1.5rem; block-size: 1.5rem; border: 2px solid var(--c-border-strong); border-radius: var(--radius-sm); font-weight: var(--fw-semibold); }
  .open { align-self: flex-start; margin-block-start: var(--space-2); font-size: var(--fs-sm); }
  dialog { max-inline-size: min(32rem, calc(100vw - 2rem)); padding: var(--space-5); border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-lg); background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow-pop); }
  dialog::backdrop { background: var(--c-scrim); }
  dialog h2 { margin-block-start: 0; }
  .ack { display: flex; align-items: flex-start; gap: var(--space-2); margin-block: var(--space-3); }
  .ack input { inline-size: 1.25rem; block-size: 1.25rem; flex: none; margin-block-start: 0.125rem; }
  .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-3); }
  @media (forced-colors: active) { .thumb { border-color: Canvas; } .pick { padding: var(--space-1) var(--space-2); border: var(--border-width) solid ButtonText; border-radius: var(--radius-sm); } }
</style>
