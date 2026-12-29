<!-- Gruppevisning som lysbord (UX-3, PLAN-UX-I18N 3.4; V2 del 3 «Gruppe»): tre soner ≥ 900 px, filmstripe med gruppene til venstre,
     scene (--c-stage) med bildene side om side i midten, detaljpanel til høyre; under 900 px stables de. Felles zoom og panorering (knapper,
     + − 0 og piler når bildeområdet har fokus, dra, Ctrl + hjul). «Beste» har moseskilt i hjørnet og 2 px ring, aldri farget bakgrunn.
     «Behold dette, flytt N» (primær), «Behold alle», «Gjør dette til beste» (ett trykk eller tast 1–9). Beskyttede bilder flyttes aldri.
     Detaljpanelet viser filnavn, mappe, dato, oppløsning og størrelse (Rydd fase C, `getAssetDetails`, bare lesing og bare lokalt), pluss begrunnelse
     og beskyttelse. Skarphet vises ikke: kjernen leverer ikke et tall brukeren kan forstå. Mangler detaljene, vises resten som før.
     Tilstand i groupState.ts. -->
<script lang="ts">
  import { onMount, onDestroy, untrack } from "svelte";
  import type { CoreBridge } from "../bridge/core-bridge";
  import type { BridgeError, Group as Grp } from "../bridge/types";
  import type { AssetDetail } from "../bridge/types-search";
  import { useBridge } from "../context";
  import Thumb from "../lib/components/Thumb.svelte";
  import { Badge, BottomBar, Banner, Button, CloudWarning, Icon, LiveRegion, PageHeader } from "../lib";
  import { fmt, tr as tx } from "../lib/i18n";
  import { formatHash, navigate } from "../router";
  import { cloudFromError, loadCloud } from "./cloud";
  import CardExplain from "./CardExplain.svelte";
  import { isProtectedAck, PROTECTED_ACK } from "./protectAck";
  import { cardReason } from "./reason";
  import { zoomKey } from "./seriesState";
  import {
    clampPan, detailFacts, findGroup, groupItems, groupProgress, initialGroup, keeperForKey, keptMarked, listGroups, movableExcept, movedBytes, nextGroupId, panBy, panKey,
    reduceGroup, sizeReport, stackAssets, stepZoom,
    type GroupEvent, type GroupItem, type GroupState,
  } from "./groupState";

  interface Props {
    bridge?: CoreBridge;
    id: number;
  }
  let { bridge, id }: Props = $props();
  // svelte-ignore state_referenced_locally
  const b = useBridge(bridge);

  let view: GroupState = $state(initialGroup);
  let gone = false;
  /** Skysynket bibliotek (leverandørkode): papirkurv er sperret synlig, med forklaring. */
  let cloud: string | null = $state(null);
  let protDialog: HTMLDialogElement | undefined = $state();

  const items = $derived(view.group ? groupItems(view.group) : []);
  /** Kort brukeren har merket «behold» (lokalt; ingenting er bestemt før «Behold dette, flytt N» trykkes). Standard: bare beste beholdes. */
  let kept: ReadonlySet<number> = $state(new Set());
  let keepRecorded = false;
  const movable = $derived(view.group ? movableExcept(view.group, kept) : []);
  const moveBytes = $derived(movedBytes(movable));
  const isKept = (it: GroupItem): boolean => it.best || it.protected || (it.cardId !== null && kept.has(it.cardId));
  function toggleKeep(it: GroupItem): void {
    if (it.cardId === null || it.best || it.protected) return;
    const next = new Set(kept);
    if (next.has(it.cardId)) next.delete(it.cardId); else next.add(it.cardId);
    kept = next;
    say($tx(next.has(it.cardId) ? "group.mark.keep" : "group.mark.move") + ", " + $tx("group.item.name", { n: it.n, total: items.length }));
  }
  const resetMarks = (): void => { kept = new Set(); say($tx("group.reset")); };
  const busy = $derived(view.phase === "working");
  const best = $derived(items.find((i) => i.best) ?? null);
  const sizes = $derived(sizeReport(items));
  const cardOf = (it: GroupItem) => view.group?.cards.find((c) => c.id === it.cardId) ?? null;
  /** Forklaringene i panelet: én per ulik begrunnelse (nesten alltid én per gruppe). */
  const explains = $derived.by(() => {
    const seen = new Set<string>();
    return items.filter((i) => i.reason !== null && !seen.has(`${i.reason}:${i.detail.kind}`) && !!seen.add(`${i.reason}:${i.detail.kind}`));
  });

  /** Bredde/høyde per bilde, fra miniatyrene. Flaten følger det smaleste, holdt mellom 3:4 og 4:3 (4:3 til målene er kjent). */
  let ratios: Record<number, number> = $state({});
  const frame = $derived(Math.max(3 / 4, Math.min(4 / 3, ...items.map((i) => ratios[i.asset] ?? 4 / 3))));

  // Felles zoom og panorering for alle bildene (0–1 per akse, 0,5 = midten).
  let zoom = $state(1);
  let pan = $state({ x: 0.5, y: 0.5 });
  let live = $state("");
  let liveSeq = 0;
  const say = (m: string): void => { liveSeq++; live = m + (liveSeq % 2 ? "" : " "); };
  function zoomTo(e: "zoomIn" | "zoomOut" | "zoomReset"): void {
    zoom = stepZoom(zoom, e);
    if (zoom === 1) pan = { x: 0.5, y: 0.5 };
    say($tx("series.zoom.level", { pct: fmt.percent(zoom) }));
  }
  const panTo = (d: "left" | "right" | "up" | "down"): void => { if (zoom > 1) pan = panBy(pan, d); };
  // Ny gruppe: tilbake til tilpasset visning.
  $effect(() => { void id; untrack(() => { zoom = 1; pan = { x: 0.5, y: 0.5 }; kept = new Set(); keepRecorded = false; }); });
  /** Ctrl + musehjul zoomer alle bildene (knappene gjør det samme). Må være ikke-passiv for å stoppe nettleserzoom. */
  function ctrlWheel(node: HTMLElement): { destroy(): void } {
    const h = (e: WheelEvent): void => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomTo(e.deltaY < 0 ? "zoomIn" : "zoomOut");
    };
    node.addEventListener("wheel", h, { passive: false });
    return { destroy: () => node.removeEventListener("wheel", h) };
  }
  /** Dra i et bilde panorerer alle (bare når zoomet inn). Knappene og tastene gjør det samme. */
  let dragging: { x: number; y: number; px: number; py: number; w: number; h: number } | null = null;
  function pdown(e: PointerEvent): void {
    if (zoom <= 1 || e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture?.(e.pointerId);
    const r = el.getBoundingClientRect();
    dragging = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, w: r.width, h: r.height };
  }
  function pmove(e: PointerEvent): void {
    const d = dragging;
    if (!d) return;
    pan = { x: clampPan(d.px - (e.clientX - d.x) / (d.w * (zoom - 1))), y: clampPan(d.py - (e.clientY - d.y) / (d.h * (zoom - 1))) };
  }
  const pup = (): void => { dragging = null; };

  function send(e: GroupEvent): void {
    view = reduceGroup(view, e);
  }
  async function load(): Promise<void> {
    try {
      const g = await findGroup(b, id);
      if (gone) return;
      if (g) send({ type: "loaded", group: g });
      else send({ type: "failed", error: { code: "unknown_card", detail: "group" } });
    } catch (e) {
      if (!gone) send({ type: "failed", error: e as BridgeError });
    }
  }
  function retry(): void {
    send({ type: "reload" });
    void load();
  }
  /** Alle grupper til listen ved siden av (leser samme kort som findGroup; vises først når den er lastet). */
  let all: Grp[] = $state([]);
  /** Filnavn, mappe, dato og oppløsning per bilde. Et tillegg: feil eller manglende svar skjuler bare disse linjene. */
  let details: ReadonlyMap<number, AssetDetail> = $state(new Map());
  async function loadDetails(assets: number[]): Promise<void> {
    try {
      const d = await b.getAssetDetails(assets);
      if (!gone) details = new Map(d.map((x) => [x.asset, x]));
    } catch { /* detaljene er et tillegg */ }
  }
  $effect(() => {
    const g = view.group;
    if (!g) return;
    const assets = groupItems(g).map((i) => i.asset);
    untrack(() => { details = new Map(); void loadDetails(assets); });
  });
  const progress = $derived(groupProgress(all, id));
  const nextId = $derived(nextGroupId(all, id));
  function skip(): void {
    navigate(nextId !== null ? { name: "group", id: nextId } : { name: "review", kind: null });
  }
  async function loadAll(): Promise<void> {
    try {
      const gs = await listGroups(b);
      if (!gone) all = gs;
    } catch { /* listen er et tillegg: feil her skal ikke stoppe gruppevisningen */ }
  }
  // Valg i listen bytter bare rute-id: komponenten lever videre, så last den nye gruppen.
  // svelte-ignore state_referenced_locally
  let shownId = id;
  $effect(() => {
    const n = id;
    untrack(() => { if (n !== shownId) { shownId = n; retry(); } });
  });
  onMount(() => {
    void load();
    void loadAll();
    void loadCloud(b).then((c) => { if (!gone) cloud = c; });
  });
  onDestroy(() => { gone = true; });

  async function makeBest(asset: number): Promise<void> {
    if (view.phase !== "ready") return;
    send({ type: "start" });
    try {
      await b.setKeeper(id, asset);
      const g = await findGroup(b, id);
      if (g) send({ type: "keeperSet", group: g });
      else send({ type: "actionFailed", error: { code: "unknown_card", detail: "group" } });
    } catch (e) {
      send({ type: "actionFailed", error: e as BridgeError });
    }
  }
  async function keepPrimary(confirmed: string[] = []): Promise<void> {
    if (view.phase !== "ready" || movable.length === 0 || cloud) return;
    send({ type: "start" });
    try {
      // Bilder merket «behold» avgjøres først (ufarlig), så papirkurven sist, slik at «Angre» tar tilbake flyttingen.
      const marked = view.group ? keptMarked(view.group, kept) : [];
      if (marked.length > 0 && !keepRecorded) { await b.decide(marked.map((c) => c.id), "keep"); keepRecorded = true; }
      send({ type: "committed", batch: await b.decide(movable.map((c) => c.id), "trash", confirmed), moved: movable.length });
    } catch (e) {
      if (isProtectedAck(e as BridgeError)) { send({ type: "askProtected" }); return; }
      cloud = cloudFromError(e as BridgeError) ?? cloud;
      send({ type: "actionFailed", error: e as BridgeError });
    }
  }
  async function keepAll(): Promise<void> {
    if (view.phase !== "ready" || !view.group) return;
    send({ type: "start" });
    try {
      await b.decide(view.group.cards.map((c) => c.id), "keep");
      navigate({ name: "review", kind: null });
    } catch (e) {
      send({ type: "actionFailed", error: e as BridgeError });
    }
  }
  async function undo(): Promise<void> {
    try { await b.undo(); } catch { /* ingenting å angre */ }
    retry();
  }
  // Beskyttet bilde: kjernen ber om bekreftelse før papirkurv. Ingenting er flyttet før brukeren sier ja.
  $effect(() => {
    if (!protDialog) return;
    if (view.askProtected && !protDialog.open) protDialog.showModal();
    else if (!view.askProtected && protDialog.open) protDialog.close();
  });
  function keydown(e: KeyboardEvent): void {
    if (!view.group || e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement).closest("input, textarea, select")) return;
    const z = zoomKey(e);
    if (z) { e.preventDefault(); zoomTo(z); return; }
    const dir = zoom > 1 && !e.shiftKey ? panKey(e.key) : null;
    if (dir) { e.preventDefault(); panTo(dir); return; }
    const asset = keeperForKey(view.group, e.key);
    if (asset !== null) { e.preventDefault(); void makeBest(asset); }
  }
</script>

<section class="group">
  <PageHeader title={$tx("group.title")} back={{ href: formatHash({ name: "review", kind: null }), label: $tx("group.back") }} />
  {#if cloud}<CloudWarning provider={cloud} />{/if}

  {#if view.phase === "loading"}
    <p role="status">{$tx("common.loading")}</p>
  {:else if view.phase === "error" && !view.group}
    <Banner tone="danger" role="alert">
      <p>{$tx("group.error.body")}</p>
      {#snippet actions()}<Button onclick={retry}>{$tx("common.retry")}</Button>{/snippet}
    </Banner>
  {:else if view.phase === "committed"}
    <Banner tone="ok" role="status">
      <p>{$tx("group.committed", { count: view.moved })}</p>
      {#snippet actions()}
        <Button onclick={undo}>{$tx("common.undo")}</Button>
        {#if nextId !== null}<Button variant="primary" onclick={skip}>{$tx("group.next")}</Button>{/if}
      {/snippet}
    </Banner>
  {:else if view.group}
    {#if view.error}<Banner tone="danger" role="alert"><p>{$tx(cloudFromError(view.error) ? "cloud.error.blocked" : "group.error.body")}</p></Banner>{/if}

    {#if progress}
      <div class="prog">
        <div class="ptxt"><span class="pn">{$tx("group.progress", { n: progress.n, total: progress.total })}</span><span class="muted">{$tx("group.left", { count: progress.left })}</span></div>
        <progress class="bar" value={progress.n} max={progress.total} aria-label={$tx("group.progress", { n: progress.n, total: progress.total })}></progress>
      </div>
    {/if}

    <div class="cq"><div class="layout">
      {#if all.length > 1}
        <ul class="rail" aria-label={$tx("review.title")}>
          {#each all as g, gi (g.id)}
            <li>
              <a class="gl" class:cur={g.id === id} href={formatHash({ name: "group", id: g.id })} aria-current={g.id === id ? "true" : undefined}
                aria-label={$tx("scene.group.row.title", { n: gi + 1 }) + ", " + $tx("scene.group.row.meta", { count: g.cards.length + (g.keeper !== null ? 1 : 0), size: fmt.bytes(g.bytes) })}>
                <span class="stack" aria-hidden="true">
                  {#each stackAssets(g) as a, i (a)}<span class="st" style:--i={i}><Thumb id={a} size="sm" fit="cover" /></span>{/each}
                </span>
                <span class="txt">
                  <span class="ttl">{$tx("scene.group.row.title", { n: gi + 1 })}</span>
                  <span class="muted sz">{$tx("scene.group.row.meta", { count: g.cards.length + (g.keeper !== null ? 1 : 0), size: fmt.bytes(g.bytes) })}</span>
                </span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}

      <div class="main">
        <p class="muted lead">{$tx("group.exact.note")}<br />{$tx("group.keys.hint")}</p>
        <LiveRegion message={live} />
        <div class="scene">
          <div class="tools" role="group" aria-label={$tx("common.zoom")}>
            <Button variant="quiet" size="sm" onStage onclick={() => zoomTo("zoomOut")} disabled={zoom <= 1} ariaKeyshortcuts="-"><span class="tb"><Icon name="zoom" />{$tx("group.zoom.out")}</span></Button>
            <Button variant="quiet" size="sm" onStage onclick={() => zoomTo("zoomIn")} disabled={zoom >= 4} ariaKeyshortcuts="+"><span class="tb"><Icon name="plus" />{$tx("group.zoom.in")}</span></Button>
            <Button variant="quiet" size="sm" onStage onclick={() => zoomTo("zoomReset")} disabled={zoom === 1} ariaKeyshortcuts="0">{$tx("series.zoom.reset")}</Button>
            <span class="zlevel" aria-hidden="true">{$tx("series.zoom.level", { pct: fmt.percent(zoom) })}</span>
            <span class="pans" role="group" aria-label={$tx("scene.group.pan.label")}>
              <Button variant="quiet" size="sm" onStage ariaLabel={$tx("scene.group.pan.left")} disabled={zoom <= 1 || pan.x <= 0} onclick={() => panTo("left")}><span aria-hidden="true">←</span></Button>
              <Button variant="quiet" size="sm" onStage ariaLabel={$tx("scene.group.pan.up")} disabled={zoom <= 1 || pan.y <= 0} onclick={() => panTo("up")}><span aria-hidden="true">↑</span></Button>
              <Button variant="quiet" size="sm" onStage ariaLabel={$tx("scene.group.pan.down")} disabled={zoom <= 1 || pan.y >= 1} onclick={() => panTo("down")}><span aria-hidden="true">↓</span></Button>
              <Button variant="quiet" size="sm" onStage ariaLabel={$tx("scene.group.pan.right")} disabled={zoom <= 1 || pan.x >= 1} onclick={() => panTo("right")}><span aria-hidden="true">→</span></Button>
            </span>
          </div>

          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <ul class="items" aria-label={$tx("group.title")} onkeydown={keydown} use:ctrlWheel style:--cols={Math.min(items.length, 4)} style:--ar={frame}>
            {#each items as it (it.asset)}
              <li class="item" class:best={it.best} class:keep={isKept(it)} class:move={!isKept(it)}>
                <div class="media">
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div class="img" class:pannable={zoom > 1} style:--z={zoom} style:--px={pan.x} style:--py={pan.y}
                    onpointerdown={pdown} onpointermove={pmove} onpointerup={pup} onpointercancel={pup}>
                    <div class="zoomer"><Thumb id={it.asset} fit="contain" onsize={(w, h) => { ratios[it.asset] = w / h; }} alt={$tx("group.item.name", { n: it.n, total: items.length })} /></div>
                  </div>
                  <span class="num" aria-hidden="true">{it.n}</span>
                  {#if it.best}<span class="flag"><Icon name="check" />{$tx("group.best")}</span>{/if}
                  <span class="mark" class:mv={!isKept(it)}><Icon name={isKept(it) ? "check" : "trash"} />{$tx(isKept(it) ? "group.mark.keep" : "group.mark.move")}</span>
                </div>
                <p class="name">{$tx("group.item.name", { n: it.n, total: items.length })}</p>
                {#if it.protected}<div class="meta"><Badge tone="warn" label={$tx("group.protected")} /></div>{/if}
                {#if !it.best}<div class="acts">
                {#if !it.protected}
                  <Button size="sm" variant="quiet" onStage disabled={busy} onclick={() => toggleKeep(it)}>{$tx(isKept(it) ? "group.toggle.move" : "group.toggle.keep")}</Button>
                {/if}
                  <Button size="sm" variant="quiet" onStage disabled={busy} ariaKeyshortcuts={it.n <= 9 ? String(it.n) : undefined} onclick={() => makeBest(it.asset)}>{$tx("group.make.best")}</Button>
                </div>{/if}
              </li>
            {/each}
          </ul>
          <p class="hint">{$tx("scene.group.pan.hint")}</p>
        </div>
        <div class="statusrow">
          <p class="status">{movable.length > 0 ? $tx("group.status", { count: movable.length, size: fmt.bytes(moveBytes) }) : $tx("group.status.none")}</p>
          {#if kept.size > 0}<Button size="sm" variant="quiet" disabled={busy} onclick={resetMarks}>{$tx("group.reset")}</Button>{/if}
        </div>
      </div>

      <aside class="panel" aria-labelledby="gp-h">
        <h2 id="gp-h">{$tx("scene.group.panel.title")}</h2>
        {#if best}<p class="muted plead">{$tx("scene.group.panel.lead", { n: best.n })}</p>{/if}
        <table class="cmp">
          <caption class="sr-only">{$tx("scene.group.panel.title")}</caption>
          <thead>
            <tr><th scope="col">{$tx("scene.group.col.image")}</th><th scope="col">{$tx("scene.group.col.details")}</th></tr>
          </thead>
          <tbody>
            {#each items as it (it.asset)}
              {@const note = sizes.notes.get(it.asset)}
              {@const card = cardOf(it)}
              {@const facts = detailFacts(details.get(it.asset))}
              <tr class:isbest={it.best}>
                <th scope="row">
                  <span class="chip" aria-hidden="true">{it.n}</span>
                  <span class="sr-only">{$tx("group.item.name", { n: it.n, total: items.length })}</span>
                  {#if it.best}<span class="tag"><Icon name="best" />{$tx("group.best")}</span>{/if}
                </th>
                <td>
                  {#if facts.name}<span class="fname">{facts.name}</span>{/if}
                  {#if facts.folder}<span class="folder">{$tx("group.detail.folder", { folder: facts.folder })}</span>{/if}
                  {#if facts.takenAt !== null}<span class="meta">{$tx("group.detail.taken", { date: fmt.date(facts.takenAt * 1000) })}</span>{/if}
                  {#if facts.res}<span class="meta">{$tx("group.detail.res", { w: fmt.number(facts.res.w), h: fmt.number(facts.res.h) })}</span>{/if}
                  {#if it.bytes !== null}<span class="val">{fmt.bytes(it.bytes)}</span>{:else}<span class="muted">{$tx("scene.group.size.unknown")}</span>{/if}
                  {#if note?.kind === "smaller"}
                    <span class="dev"><Icon name="info" />{$tx("scene.group.dev.smaller", { size: fmt.bytes(note.delta) })}</span>
                  {:else if note?.kind === "largest"}
                    <span class="dev"><Icon name="info" />{$tx("scene.group.dev.largest")}</span>
                  {/if}
                  <span class="why">{#if it.best}{$tx("scene.group.keeper.reason")}{:else if card}{cardReason(card)}{/if}</span>
                  {#if it.protected}<span class="dev"><Icon name="warn" />{$tx("group.protected")}</span>{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if sizes.allSame}<p class="same"><Icon name="ok" />{$tx("scene.group.dev.same")}</p>{/if}
        {#each explains as it (it.asset)}
          {#if it.reason}<CardExplain reason={it.reason} detail={it.detail} confidence={it.confidence ?? undefined}
            asset={it.asset} peer={view.group?.keeper ?? undefined} />{/if}
        {/each}
      </aside>
    </div></div>

    <BottomBar ariaLabel={$tx("group.title")} announce="" label={$tx("group.keep.primary", { count: movable.length })}
      disabled={busy || (!cloud && movable.length === 0)} blocked={!!cloud} describedby="cloud-why" onclick={() => keepPrimary()}>
      {#snippet secondary()}
        <Button disabled={busy} onclick={skip}>{$tx("group.skip")}</Button>
        <Button disabled={busy} onclick={keepAll}>{$tx("group.keep.all")}</Button>
      {/snippet}
    </BottomBar>
  {/if}

  <dialog bind:this={protDialog} aria-labelledby="gr-pt" onclose={() => send({ type: "dismissAsk" })}>
    <h2 id="gr-pt">{$tx("series.ack.title")}</h2>
    <p>{$tx("series.ack.body")}</p>
    <div class="actions">
      <Button onclick={() => send({ type: "dismissAsk" })}>{$tx("series.ack.cancel")}</Button>
      <Button variant="danger" onclick={() => keepPrimary([PROTECTED_ACK])}>{$tx("series.ack.go")}</Button>
    </div>
  </dialog>
</section>

<style>
  .group { max-inline-size: var(--w-wide); }
  /* Egen beholder (ikke .group): container-type gir inneslutning som ville gjort den til forelder for den faste bunnlinjen. */
  .cq { container-type: inline-size; }
  .muted { color: var(--c-text-muted); }
  .prog { display: grid; gap: var(--space-2); max-inline-size: 24rem; margin-block-end: var(--space-3); }
  .ptxt { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-2); font-size: var(--fs-sm); font-variant-numeric: var(--num); }
  .pn { font-weight: var(--fw-semibold); }
  .bar { inline-size: 100%; block-size: 0.5rem; appearance: none; border: 0; border-radius: var(--radius-pill); background: var(--c-surface-sunken); overflow: hidden; accent-color: var(--c-accent); }
  .bar::-webkit-progress-bar { background: var(--c-surface-sunken); }
  .bar::-webkit-progress-value { background: var(--c-accent); border-radius: var(--radius-pill); }
  .bar::-moz-progress-bar { background: var(--c-accent); }
  .statusrow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-block-start: var(--space-3); }
  .status { margin: 0; font-weight: var(--fw-semibold); font-variant-numeric: var(--num); }
  .lead { margin: 0 0 var(--space-3); font-size: var(--fs-sm); max-inline-size: 62ch; }
  :global(.group .banner p) { margin: 0; }
  ul { list-style: none; margin: 0; padding: 0; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); align-items: start; --rail-w: 5rem; }
  .main { min-inline-size: 0; }

  /* Filmstripe: én rad per gruppe med overlappende miniatyrstabel (V2 del 3). Stablet: vannrett rad som ruller. */
  .rail { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .rail li { flex: 1 1 11rem; min-inline-size: 0; }
  .gl { position: relative; display: flex; align-items: center; gap: var(--space-3); min-block-size: var(--row-h); padding: var(--space-2); color: var(--c-text); text-decoration: none; border: 2px solid transparent; border-radius: var(--radius-md); }
  .gl:hover { background: var(--c-surface-hover); }
  .gl.cur { border-color: var(--c-selected); background: var(--c-surface); }
  .stack { position: relative; flex: none; inline-size: 4.25rem; block-size: 2.75rem; }
  .st { position: absolute; inset-block-start: 0; inset-inline-start: calc(var(--i) * 0.75rem); z-index: calc(3 - var(--i)); inline-size: 2.75rem; block-size: 2.75rem; overflow: hidden; border: 2px solid var(--c-bg); border-radius: var(--radius-xs); background: var(--c-well); }
  .txt { display: flex; flex-direction: column; min-inline-size: 0; overflow-wrap: anywhere; }
  .ttl { font-weight: var(--fw-medium); }
  .sz { font-size: var(--fs-sm); font-variant-numeric: var(--num); font-weight: var(--fw-regular); }
  .gl.cur .ttl { font-weight: var(--fw-semibold); }

  /* Scenen: mørk og nøytral i begge moduser; bildene ligger rett på flaten uten ramme. */
  .scene { display: flex; flex-direction: column; gap: var(--space-2); min-block-size: clamp(20rem, 60vh, 44rem); padding: var(--space-2); border-radius: var(--radius-md); background: var(--c-stage); color: var(--c-stage-text); --c-well: var(--c-stage); --photo-outline: none; --c-text-muted: var(--c-stage-muted); }
  .scene :global(:focus-visible) { outline-color: var(--c-stage-focus); }
  .scene :global(.thumb) { border-radius: 0; }
  .tools { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); }
  .tb { display: inline-flex; align-items: center; gap: var(--space-1); }
  .tb :global(.icon) { inline-size: 1.125rem; block-size: 1.125rem; }
  .zlevel { color: var(--c-stage-muted); font-size: var(--fs-sm); font-variant-numeric: var(--num); }
  .pans { display: inline-flex; gap: var(--space-1); margin-inline-start: auto; }
  .pans :global(.btn) { min-inline-size: var(--control-sm); padding-inline: var(--space-2); }
  .hint { margin: 0; color: var(--c-stage-muted); font-size: var(--fs-xs); }

  .items { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); gap: var(--space-2); margin: auto 0; }
  .item { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-1); min-inline-size: 0; }
  .media { position: relative; }
  .img { position: relative; overflow: hidden; aspect-ratio: 4 / 3; background: var(--c-stage); }
  /* Knappene ligger rett i kortet i smale flater, og ved siden av hverandre når det er plass (se containerspørringen). */
  .acts { display: contents; }
  .img.pannable { cursor: grab; touch-action: none; }
  .item.best .img { outline: 2px solid var(--c-stage-ok); outline-offset: 2px; }
  .zoomer { position: absolute; inset: 0; transform-origin: 0 0; transform: translate(calc(var(--px, 0.5) * (var(--z, 1) - 1) * -100%), calc(var(--py, 0.5) * (var(--z, 1) - 1) * -100%)) scale(var(--z, 1)); }
  .num { position: absolute; inset-block-start: var(--space-2); inset-inline-start: var(--space-2); min-inline-size: 1.5rem; padding: 0 var(--space-2); text-align: center; background: var(--c-stage); color: var(--c-stage-text); border: var(--border-width) solid var(--c-stage-muted); border-radius: var(--radius-pill); font-size: var(--fs-sm); font-weight: var(--fw-semibold); font-variant-numeric: var(--num); pointer-events: none; }
  /* Moseskilt i hjørnet (ikon + tekst); aldri farget bakgrunn bak bildet. */
  .flag { position: absolute; inset-block-end: var(--space-2); inset-inline-start: var(--space-2); display: inline-flex; align-items: center; gap: var(--space-1); max-inline-size: calc(100% - var(--space-4)); padding: 0 var(--space-2); border-radius: var(--radius-xs); background: var(--c-stage-ok); color: var(--c-stage); font-size: var(--fs-sm); font-weight: var(--fw-semibold); pointer-events: none; }
  .flag :global(.icon) { inline-size: 1rem; block-size: 1rem; flex: none; }
  /* Merke øverst til høyre: Beholdes (grønt) eller Flyttes til papirkurv (rødt); alltid ikon + tekst. */
  .mark { position: absolute; inset-block-start: var(--space-2); inset-inline-end: var(--space-2); display: inline-flex; align-items: center; gap: var(--space-1); max-inline-size: calc(100% - 3.5rem); padding: 0 var(--space-2); border-radius: var(--radius-xs); background: var(--c-stage-ok); color: var(--c-stage); font-size: var(--fs-sm); font-weight: var(--fw-semibold); pointer-events: none; }
  .mark.mv { background: var(--c-stage-danger); }
  .mark :global(.icon) { inline-size: 1rem; block-size: 1rem; flex: none; }
  .item.move .img { outline: 2px solid var(--c-stage-danger); outline-offset: 2px; }
  .item.keep .img { outline: 2px solid var(--c-stage-ok); outline-offset: 2px; }
  .name { margin: 0; font-size: var(--fs-sm); font-weight: var(--fw-medium); }
  .meta { display: flex; flex-wrap: wrap; gap: var(--space-1); }
  .item :global(.btn) { margin-block-start: auto; justify-content: center; }

  .panel { min-inline-size: 0; padding: var(--space-3); border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-md); background: var(--c-surface); }
  .panel h2 { margin: 0 0 var(--space-1); font-size: var(--fs-lg); font-weight: var(--fw-semibold); line-height: var(--lh-heading); }
  .plead { margin: 0 0 var(--space-3); font-size: var(--fs-sm); }
  .cmp { inline-size: 100%; table-layout: fixed; border-collapse: collapse; font-size: var(--fs-sm); }
  .cmp th, .cmp td { padding: var(--space-2) var(--space-1); overflow-wrap: break-word; text-align: start; vertical-align: top; border-block-end: var(--border-width) solid var(--c-border-subtle); }
  .cmp thead th { color: var(--c-text-muted); font-size: var(--fs-xs); font-weight: var(--fw-medium); }
  .cmp tbody th { font-weight: var(--fw-medium); }
  .cmp th:first-child { inline-size: 35%; }
  .cmp td, .cmp th { overflow-wrap: anywhere; }
  .cmp td { font-variant-numeric: var(--num); }
  .chip { display: inline-grid; place-items: center; min-inline-size: 1.5rem; block-size: 1.5rem; padding-inline: var(--space-1); border: var(--border-width) solid var(--c-border-strong); border-radius: var(--radius-pill); font-weight: var(--fw-semibold); }
  .tag { display: inline-flex; align-items: center; gap: var(--space-1); margin-inline-start: var(--space-1); color: var(--c-ok); font-weight: var(--fw-semibold); }
  .tag :global(.icon), .dev :global(.icon), .same :global(.icon) { inline-size: 1rem; block-size: 1rem; flex: none; }
  .fname { display: block; font-weight: var(--fw-semibold); overflow-wrap: anywhere; }
  .folder { display: block; color: var(--c-text-muted); font-size: var(--fs-sm); overflow-wrap: anywhere; }
  .meta { display: block; font-variant-numeric: var(--num); }
  .val { display: block; font-weight: var(--fw-medium); }
  .why { display: block; color: var(--c-text-muted); }
  .why:empty { display: none; }
  /* Avvik utheves med ikon + tekst + vekt (aldri bare farge). */
  .dev { display: flex; align-items: flex-start; gap: var(--space-1); margin-block-start: var(--space-1); font-weight: var(--fw-semibold); }
  .same { display: flex; align-items: center; gap: var(--space-1); margin: var(--space-2) 0 0; font-size: var(--fs-sm); color: var(--c-ok); }

  /* Containerspørringer (rem følger rot-skriftstørrelsen, media-spørringer gjør ikke det): holder ved 200 % og stor skrift. */
  @container (min-width: 40rem) { .items { grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); } }
  @container (min-width: 56.25rem) {
    /* Detaljene ligger under scenen, så bildene får hele bredden; de flytter til siden først når det er plass til begge (84rem). */
    .layout { grid-template-columns: var(--rail-w) minmax(0, 1fr); gap: var(--space-3); }
    .main, .panel { grid-column: 2; }
    .rail { grid-row: 1 / span 2; flex-direction: column; flex-wrap: nowrap; position: sticky; inset-block-start: var(--space-4); }
    .rail li { flex: none; }
    .gl { flex-direction: column; justify-content: center; padding-inline: var(--space-1); }
    .stack { inline-size: 3.5rem; }
    .st { inline-size: 2.25rem; block-size: 2.25rem; inset-inline-start: calc(var(--i) * 0.625rem); }
    .stack { block-size: 2.25rem; }
    /* Smal filmstripe: bare stabelen; teksten er fortsatt tilgjengelig navn. */
    .txt { display: none; }
    /* Bildeflaten følger det smaleste bildet i gruppen, så stående bilder også blir store; taket holder knappene over bunnlinjen. */
    .img { inline-size: 100%; aspect-ratio: var(--ar, 1.3333); max-block-size: max(12rem, calc(100svh - 28rem)); }
    .acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-1) var(--space-2); margin-block-start: auto; }
    .cmp th:first-child { inline-size: 9rem; }
  }
  @container (min-width: 64rem) {
    .layout { --rail-w: var(--strip-w); }
    .gl { flex-direction: row; justify-content: flex-start; padding-inline: var(--space-2); }
    .stack { inline-size: 3.75rem; }
    .txt { display: flex; }
  }
  @container (min-width: 84rem) {
    .layout { grid-template-columns: var(--rail-w) minmax(0, 1fr) var(--panel-w); }
    .rail, .panel { grid-row: 1; }
    .panel { grid-column: 3; position: sticky; inset-block-start: var(--space-4); }
    .cmp th:first-child { inline-size: 35%; }
  }
  @media (prefers-reduced-motion: no-preference) { .zoomer { transition: transform var(--dur-2) var(--ease-out); } }
  @media (prefers-reduced-motion: reduce) { .zoomer { transition: none; } }
  dialog { max-inline-size: min(32rem, calc(100vw - 2rem)); padding: var(--space-5); border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-lg); background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow-pop); }
  dialog::backdrop { background: var(--c-scrim); }
  dialog h2 { margin-block-start: 0; font-size: var(--fs-lg); }
  .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-3); }
  @media (forced-colors: active) {
    .item.best .img { outline-color: Highlight; }
    .flag, .mark, .mark.mv { background: Highlight; color: HighlightText; }
    .item.move .img { outline-style: dashed; outline-color: CanvasText; }
    .gl.cur { border-color: Highlight; }
    .num, .scene { border: var(--border-width) solid CanvasText; }
  }
</style>
