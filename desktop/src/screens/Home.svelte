<!-- Hjem (UX-2, PLAN-UX-I18N 3.2; M10 Loft): kompakt ring + nøkkeltall i ett kort, kategorier som StatTile-rutenett, mappe og skann som statuslinjer, bannere. Ring («X kan ryddes»), kategorikort, Rask opprydding (eneste aksentknapp), skannstatus
     med Pause/Fortsett/Avbryt, «Legg til mappe», papirkurvlenke, utløpt-banner. Tilstand i homeState.ts, effekter i homeFlow.ts.
     Ringen har alltid tekstekvivalent. -->
<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import type { CoreBridge } from "../bridge/core-bridge";
  import { KIND_CODES, type BridgeError, type KindCode, type LibraryRoot } from "../bridge/types";
  import { useBridge } from "../context";
  import { Badge, Banner, Button, Card, CloudWarning, LiveRegion, PageHeader, ThumbMosaic } from "../lib";
  import { fmt, tr } from "../lib/i18n";
  import { formatHash, navigate } from "../router";
  import { pendingUpdate } from "./updateFlow";
  import DashboardPanel from "./DashboardPanel.svelte";
  import FolderDialog from "./FolderDialog.svelte";
  import IndexingStatus from "./IndexingStatus.svelte";
  import "./sheet.css";
  import { addFolder, addRoot, controlScan, removeRoot, type ScanNote } from "./homeFlow";
  import { initialHome, kindOf, neverScanned, pendingCount, reduceHome, type HomeEvent, type HomeView } from "./homeState";
  import { coverKey, loadCovers, type Covers } from "./covers";

  interface Props {
    bridge?: CoreBridge;
    /** Pollingintervall under skann (ms). */
    pollMs?: number;
  }
  let { bridge, pollMs = 1000 }: Props = $props();
  // svelte-ignore state_referenced_locally
  const b = useBridge(bridge);

  let view: HomeView = $state(initialHome);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;

  const catKey = {
    exact_dup: "home.cat.exact_dup", visual_dup: "home.cat.visual_dup",
    blurry: "home.cat.blurry", screenshot: "home.cat.screenshot", series: "home.cat.series", rule: "home.cat.rule",
  } as const satisfies Record<KindCode, string>;

  function send(e: HomeEvent): void {
    view = reduceHome(view, e);
  }
  async function load(): Promise<void> {
    clearTimeout(timer);
    // Mappen hentes samtidig, og settes før tallene vises: ellers ber skjermen et øyeblikk om en mappe som alt er valgt.
    const folder = b.getLibrary().catch(() => library); // mappe vises bare når den er kjent
    try {
      const s = await b.getState();
      library = await folder;
      send({ type: "loaded", summary: s });
    } catch (e) {
      send({ type: "failed", error: e as BridgeError });
    }
    if (!gone && view.kind === "scanning") timer = setTimeout(load, pollMs);
  }
  let library: string | null = $state(null);
  let note: ScanNote = $state(null);
  let folderOpen = $state(false);
  let rootError: BridgeError | null = $state(null);
  let removing: LibraryRoot | null = $state(null);
  let removeBusy = $state(false);
  let removeDlg: HTMLDialogElement | undefined = $state();

  async function control(action: "pause" | "resume" | "cancel" | "start"): Promise<void> {
    note = await controlScan(b, action);
    await load();
  }
  async function chooseFolder(path: string): Promise<boolean> {
    const r = await addFolder(b, path);
    if (!r.ok) return false;
    folderOpen = false;
    note = null;
    await load();
    return true;
  }
  /** Legg til en mappe **uten** å erstatte primærmappen. Feil (overlapp, karantene) vises, ingen andre endringer. */
  async function chooseRoot(path: string): Promise<boolean> {
    const r = await addRoot(b, path);
    if (!r.ok) {
      rootError = r.error;
      return false;
    }
    folderOpen = false;
    rootError = null;
    await load();
    return true;
  }
  function askRemove(root: LibraryRoot): void {
    removing = root;
    rootError = null;
    void tick().then(() => removeDlg?.showModal());
  }
  async function confirmRemove(): Promise<void> {
    if (!removing) return;
    removeBusy = true;
    const key = removing.key;
    const r = await removeRoot(b, key);
    removeBusy = false;
    if (r.ok) {
      removing = null;
      removeDlg?.close();
      await load();
    } else {
      rootError = r.error;
      removeDlg?.close();
    }
  }
  function retry(): void {
    send({ type: "retry" });
    void load();
  }
  /** Forsidebilder per kategori og bibliotekets størrelse (lagringsstolpen). Hentes på nytt bare når tallene endres. */
  let covers: Covers = $state({});
  let libraryBytes = $state(0);
  let coversFor = "";
  $effect(() => {
    const s = summary;
    if (!s) return;
    const key = coverKey(s.perKind);
    if (key === coversFor) return;
    coversFor = key;
    void loadCovers(b, s.perKind).then((c) => { if (!gone && coversFor === key) covers = c; });
    b.getDashboard().then((d) => { if (!gone) libraryBytes = d.activeBytes; }).catch(() => undefined);
  });
  onMount(() => void load());
  onDestroy(() => { gone = true; clearTimeout(timer); });

  const summary = $derived(view.kind === "scanning" || view.kind === "ready" || view.kind === "allClean" ? view.summary : null);
  /** «Legg til mappe»: flermapper → ny rot (addRoot), ellers erstatter primærmappen (addFolder). */
  const kindsWithFinds = $derived(summary ? summary.perKind.filter((k) => k.count > 0).length : 0);
  const photoTotal = $derived(summary ? pendingCount(summary) : 0);
  /** Lagringsstolpe: ett segment per kategori med funn (fast farge per kategori, også når andre er tomme), papirkurv, og resten («beholdes»). Brøker av `total`. */
  const bar = $derived.by(() => {
    if (!summary) return null;
    const segs = KIND_CODES.map((kind, i) => ({ kind, bytes: kindOf(summary, kind).bytes, tone: i + 1 })).filter((x) => x.bytes > 0);
    const found = segs.reduce((n, x) => n + x.bytes, 0);
    const total = Math.max(libraryBytes, found + summary.trashBytes);
    if (libraryBytes <= 0 || total <= 0) return null;
    return { segs, found, total, keep: Math.max(0, total - found - summary.trashBytes), pct: Math.min(1, summary.reclaimableBytes / total) };
  });
  const addIsRoot = $derived(summary?.roots != null && summary.roots.length > 1);
</script>

{#snippet folders()}
{#if summary}
    {#if summary.roots && summary.roots.length > 1}
      <div class="strip roots">
        <ul class="roots-list" role="list" aria-label={$tr("home.roots.title")}>
          {#each summary.roots as r (r.key)}
            <li class="root">
              <div class="root-info">
                <p class="path" title={r.path}>{r.path}</p>
                <div class="tags">
                  {#if r.primary}<Badge label={$tr("home.roots.primary")} />{/if}
                  {#if r.cloudSync}<Badge label={$tr("home.roots.cloud_sync")} tone="warn" />{/if}
                </div>
              </div>
              {#if !r.primary}
                <Button size="sm" onclick={() => askRemove(r)}>{$tr("home.roots.remove")}</Button>
              {/if}
            </li>
          {/each}
        </ul>
        <Button size="sm" onclick={() => (folderOpen = true)}>{$tr("home.roots.add")}</Button>
      </div>
      {#if rootError}<p role="alert" class="muted">{$tr("home.roots.error.not_a_folder", { path: rootError.detail })}</p>{/if}
    {:else}
      <div class="strip folder">
        <p class="path">{library ? $tr("home.folder.current", { path: library }) : $tr("home.folder.none")}</p>
        <Button size="sm" onclick={() => (folderOpen = true)}>{$tr("home.folder.add")}</Button>
      </div>
    {/if}
{/if}
{/snippet}

<section class="home">
  <PageHeader title={$tr("home.title")} />

  {#if view.kind === "loading"}
    <p role="status">{$tr("common.loading")}</p>
  {:else if view.kind === "error"}
    <p role="alert">{$tr("home.error.body")}</p>
    <Button onclick={retry}>{$tr("common.retry")}</Button>
  {:else if summary}
    {#if summary.cloudSync}<CloudWarning provider={summary.cloudSync} />{/if}

    {#if $pendingUpdate}
      <Banner tone="info" role="status">
        <p>{$tr("home.update.banner", { version: $pendingUpdate.version })}</p>
        {#snippet actions()}<a href={formatHash({ name: "settings" })}>{$tr("nav.settings")}</a>{/snippet}
      </Banner>
    {/if}
    {#if summary.trashExpired > 0}
      <Banner tone="warn" role="status">
        <p>{$tr("home.expired.banner", { count: summary.trashExpired })}</p>
        {#snippet actions()}<a href={formatHash({ name: "trash" })}>{$tr("nav.trash")}</a>{/snippet}
      </Banner>
    {/if}

    {#if neverScanned(summary) || !library}{@render folders()}{/if}

    {#if view.kind === "scanning" || view.kind === "paused"}
      <div class="strip scan">
        {#if view.kind === "scanning"}
          <p class="path">{$tr("home.scan.progress", { done: fmt.number(view.done), total: fmt.number(view.total) })}</p>
          <progress aria-hidden="true" max={Math.max(1, view.total)} value={view.done}></progress>
          <LiveRegion message={$tr("a11y.live.scan", { done: fmt.number(view.done), total: fmt.number(view.total) })} delay={2000} />
        {:else}
          <p class="path" role="status">{$tr("home.scan.paused")}</p>
        {/if}
        <div class="ctl" role="group" aria-label={$tr("home.scan.controls")}>
          {#if view.kind === "scanning"}
            <Button size="sm" onclick={() => void control("pause")}>{$tr("home.scan.pause")}</Button>
          {:else}
            <Button size="sm" onclick={() => void control("resume")}>{$tr("home.scan.resume")}</Button>
          {/if}
          <Button size="sm" onclick={() => void control("cancel")}>{$tr("home.scan.cancel")}</Button>
        </div>
      </div>
    {/if}
    <IndexingStatus bridge={b} />
    {#if note === "cancelled"}<p class="muted" role="status">{$tr("home.scan.cancelled")}</p>{/if}
    {#if note === "error"}<p role="alert">{$tr("home.scan.error")}</p>{/if}

    {#if view.kind === "allClean"}
      <Card>
        <p class="clean">{$tr("home.clean.body")}</p>
        <a href={formatHash({ name: "trash" })}>{$tr("home.trash.link", { count: summary.trashCount })}</a>
      </Card>
    {:else if neverScanned(summary) && view.kind === "ready"}
      <Card>
        <p class="idle">{$tr(library ? "home.idle.ready" : "home.idle.body")}</p>
        {#if library}
          <Button variant="primary" onclick={() => void control("start")}>{$tr("home.scan.start")}</Button>
        {/if}
        <p class="after"><a href={formatHash({ name: "trash" })}>{$tr("home.trash.link", { count: summary.trashCount })}</a></p>
      </Card>
    {:else}
      <div class="hero">
        <p class="display">{$tr("home2.hero.title", { size: fmt.bytes(summary.reclaimableBytes) })}</p>
        <p class="sub">{$tr("home2.hero.sub", { count: photoTotal, kinds: kindsWithFinds })}</p>
        <div class="acts">
          <Button variant="primary" disabled={pendingCount(summary) === 0} onclick={() => navigate({ name: "cards", kind: null })}>{$tr("home.quick.button")}</Button>
          <Button variant="quiet" disabled={pendingCount(summary) === 0} onclick={() => navigate({ name: "review", kind: null })}>{$tr("home2.hero.all")}</Button>
          <a href={formatHash({ name: "trash" })}>{$tr("home.trash.link", { count: summary.trashCount })}</a>
        </div>
      </div>
      {#if bar}
        <div class="space">
          <h2 class="eyebrow" id="space-t">{$tr("home2.bar.title")}</h2>
          <div class="bar" role="img" aria-labelledby="space-t space-s">
            {#each bar.segs as sg (sg.kind)}<span class="seg s{sg.tone}" style:flex-grow={sg.bytes}></span>{/each}
            {#if summary.trashBytes > 0}<span class="seg trash" style:flex-grow={summary.trashBytes}></span>{/if}
            <span class="seg keep" style:flex-grow={bar.keep}></span>
          </div>
          <p class="muted sum" id="space-s">{$tr("home2.bar.summary", { pct: fmt.percent(bar.pct), total: fmt.bytes(bar.total) })}</p>
          <ul class="legend">
            {#each bar.segs as sg (sg.kind)}<li><span class="sw s{sg.tone}" aria-hidden="true"></span>{$tr(catKey[sg.kind])} <span class="muted">{fmt.bytes(sg.bytes)}</span></li>{/each}
            {#if summary.trashBytes > 0}<li><span class="sw trash" aria-hidden="true"></span>{$tr("home2.bar.trash")} <span class="muted">{fmt.bytes(summary.trashBytes)}</span></li>{/if}
            <li><span class="sw keep" aria-hidden="true"></span>{$tr("home2.bar.keep")} <span class="muted">{fmt.bytes(bar.keep)}</span></li>
          </ul>
        </div>
      {/if}
      <ul class="cats">
        {#each KIND_CODES as kind (kind)}
          {@const k = kindOf(summary, kind)}
          <li>
            {#snippet body()}
              {#if k.count > 0}
                <ThumbMosaic ids={covers[kind] ?? []} total={k.count} />
              {:else}
                <span class="none" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 18l6-8 4 5 3-3 5 6" /></svg></span>
              {/if}
              <span class="name">{$tr(catKey[kind])}</span>
              {#if k.count > 0}
                <span class="size">{fmt.bytes(k.bytes)}</span>
                <span class="muted count">{$tr("common.count.photos", { count: k.count })}</span>
              {:else}
                <span class="muted count">{$tr("home2.cat.empty")}</span>
              {/if}
            {/snippet}
            {#if k.count > 0}
              <a class="cat" href={formatHash({ name: "review", kind })}>{@render body()}</a>
            {:else}
              <div class="cat idle">{@render body()}</div>
            {/if}
          </li>
        {/each}
      </ul>
      <div class="dash"><DashboardPanel /></div>
      {#if !(neverScanned(summary) || !library)}<div class="foot">{@render folders()}</div>{/if}
    {/if}
  {/if}
  <FolderDialog bridge={b} open={folderOpen} onSubmit={addIsRoot ? chooseRoot : chooseFolder} onClose={() => (folderOpen = false)} />
  <dialog class="sheet confirm" bind:this={removeDlg} aria-labelledby="rm-t" onclose={() => (removing = null)}>
    <form onsubmit={confirmRemove} novalidate>
      <div class="sheet-body">
        <h2 id="rm-t">{$tr("home.roots.confirm.title")}</h2>
        <p>{$tr("home.roots.confirm.body", { path: removing?.path ?? "" })}</p>
        <div class="acts-row">
          <Button onclick={() => removeDlg?.close()}>{$tr("home.roots.confirm.keep")}</Button>
          <Button variant="danger" disabled={removeBusy} onclick={() => void confirmRemove()}>
            {$tr("home.roots.confirm.go")}
          </Button>
        </div>
      </div>
    </form>
  </dialog>
</section>

<style>
  .home { container-type: inline-size; max-inline-size: var(--w-wide); }
  p { margin-block: 0 var(--space-3); }
  .muted { color: var(--c-text-muted); }
  .clean, .idle { font-size: var(--fs-lg); }
  .after { margin-block: var(--space-4) 0; }
  .strip { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-block-end: var(--space-4); padding: var(--space-2) var(--space-3) var(--space-2) var(--space-4); background: var(--c-surface-sunken); border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-md); }
  .strip p { margin: 0; }
  .path { flex: 1 1 14rem; min-inline-size: 0; overflow-wrap: anywhere; }
  .folder .path { color: var(--c-text-muted); }
  /* Flere mapper: hver rot med sti, merke og (for ikke-primære) fjern-knapp. */
  .roots { gap: var(--space-2) var(--space-3); }
  .roots-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-1); flex: 1 1 14rem; min-inline-size: 0; }
  .root { display: flex; align-items: center; gap: var(--space-2); min-inline-size: 0; }
  .root-info { flex: 1 1 auto; min-inline-size: 0; display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
  .root .path { flex: 1 1 12rem; color: var(--c-text); }
  .tags { display: inline-flex; gap: var(--space-1); flex-wrap: wrap; }
  .sheet.confirm { inset-inline: auto; max-inline-size: 28rem; }
  .sheet.confirm .sheet-body { display: flex; flex-direction: column; gap: var(--space-3); }
  .acts-row { display: flex; justify-content: flex-end; gap: var(--space-2); margin-block-start: var(--space-2); }
  progress { flex: 1 1 8rem; max-inline-size: 16rem; block-size: var(--space-2); accent-color: var(--c-accent); }
  .ctl { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .dash { margin-block-start: var(--space-4); }
  .hero { padding-block: var(--space-4) var(--space-5); }
  .display { font-family: var(--font-display); margin: 0; font-size: var(--fs-display); font-weight: var(--fw-display); letter-spacing: var(--ls-tight); line-height: var(--lh-tight); font-variant-numeric: var(--num-display); }
  .sub { margin: var(--space-1) 0 0; font-size: var(--fs-lg); color: var(--c-text-muted); }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); margin-block-start: var(--space-4); }
  .space { margin-block-end: var(--space-5); }
  .eyebrow { margin: 0 0 var(--space-2); font-size: var(--fs-2xs); font-weight: var(--fw-semibold); letter-spacing: var(--ls-caps); text-transform: uppercase; color: var(--c-text-muted); }
  .bar { display: flex; gap: 2px; block-size: 0.75rem; border-radius: var(--radius-pill); overflow: hidden; background: var(--c-surface-sunken); }
  .seg { min-inline-size: 3px; flex-basis: 0; }
  .s1 { background: var(--c-seg-1); } .s2 { background: var(--c-seg-2); } .s3 { background: var(--c-seg-3); } .s4 { background: var(--c-seg-4); } .s5 { background: var(--c-seg-5); } .s6 { background: var(--c-seg-6); }
  .trash { background: var(--c-danger); }
  .keep { background: var(--c-surface-sunken); box-shadow: inset 0 0 0 1px var(--c-border); }
  .sum { margin: var(--space-2) 0 var(--space-1); font-size: var(--fs-sm); }
  .legend { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); font-size: var(--fs-sm); }
  .legend li { display: inline-flex; align-items: center; gap: var(--space-1); }
  .sw { display: inline-block; inline-size: 0.625rem; block-size: 0.625rem; border-radius: 2px; margin-inline-end: var(--space-1); }
  .cats { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-5) var(--space-4); grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--card-min)), 1fr)); }
  /* Smale flater: to kort i bredden, ellers blir de seks kategoriene seks skjermhøyder. */
  @container (max-width: 40rem) { .cats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4) var(--space-3); } }
  /* Kollasjkort: ingen ramme eller flate; bildene er kortet. Hover/fokus løfter bare tittelen (aldri «valgt»-utseende). */
  .cat { display: grid; gap: var(--space-1); color: var(--c-text); text-decoration: none; border-radius: var(--radius-sm); }
  a.cat:hover .name { text-decoration: underline; }
  .name { margin-block-start: var(--space-2); font-weight: var(--fw-medium); }
  .size { font-family: var(--font-display); font-size: var(--fs-2xl); font-weight: var(--fw-semibold); letter-spacing: var(--ls-tight); font-variant-numeric: var(--num-display); line-height: var(--lh-tight); }
  .count { font-size: var(--fs-sm); }
  .none { display: grid; place-items: center; aspect-ratio: 16 / 10; border-radius: var(--radius-xs); background: var(--c-well); color: var(--c-text-muted); }
  .none svg { inline-size: 2rem; block-size: 2rem; }
  .foot { margin-block-start: var(--space-5); opacity: 0.95; }
  .foot .strip { background: transparent; border-style: dashed; }
  @media (forced-colors: active) { .seg { background: CanvasText; } .keep { background: Canvas; box-shadow: inset 0 0 0 1px CanvasText; } .bar { border: 1px solid CanvasText; } }
</style>
