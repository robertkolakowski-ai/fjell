<!-- Søk (docs/v1/SOK.md): lokalt søk på metadata i indeksen: filnavn, mappe, dato, type og kamera-EXIF. Skjer i kjernen; ingenting
     sendes ut. Resultatet er et enkelt rutenett med miniatyrer. Bare visning: ingen sletting herfra (Gjennomgang har angre og
     bekreftelser). Tilstand og kall i searchFlow.ts. Ingen ny hurtigtast. -->
<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { CoreBridge } from "../bridge/core-bridge";
  import { SEARCH_KIND_CODES, SEARCH_SORT_CODES } from "../bridge/types-search";
  import { useBridge } from "../context";
  import { Badge, Banner, Button, Card, Icon, LiveRegion, PageHeader } from "../lib";
  import SearchViewer from "./SearchViewer.svelte";
  import Thumb from "../lib/components/Thumb.svelte";
  import { fmt, tr } from "../lib/i18n";
  import { emptyForm, initialSearch, isEmptyForm, SearchSession, type SearchForm, type SearchState } from "./searchFlow";

  interface Props { bridge?: CoreBridge }
  let { bridge }: Props = $props();
  // svelte-ignore state_referenced_locally
  const b = useBridge(bridge);
  const session = new SearchSession(b, (s) => (view = s));

  let view: SearchState = $state(initialSearch);
  /** Treffet som vises stort (plass i listen), eller null. */
  let viewing: number | null = $state(null);
  /** Feilkode per miniatyr: forklaringen tegnes på flisen og står i knappens navn (som i PhotoTile). */
  let errs: Record<number, string | null> = $state({});
  const KNOWN = ["unavailable", "cloud_placeholder", "corrupt", "not_found", "no_library"];
  const explain = (code: string): string => $tr(`thumb.error.${KNOWN.includes(code) ? code : "unavailable"}` as "thumb.error.unavailable");
  let grid: HTMLElement | undefined = $state();
  let form: SearchForm = $state({ ...emptyForm });

  const kindLabel = (k: (typeof SEARCH_KIND_CODES)[number]): string => $tr(`search.kind.${k}` as "search.kind.duplicate");
  const status = $derived(
    view.phase !== "ready" ? ""
    : view.total === 0 ? $tr("search.status.none")
    : view.capped ? $tr("search.status.capped", { count: view.total })
    : $tr("search.status.count", { count: view.total }),
  );

  function change(patch: Partial<SearchForm>, immediate: boolean): void {
    form = { ...form, ...patch };
    session.update($state.snapshot(form), immediate);
  }
  function reset(): void {
    form = { ...emptyForm, sort: form.sort };
    session.update($state.snapshot(form), true);
  }

  /** Lukket: fokus til treffet som sist ble vist (det kan være et annet enn det som ble åpnet). */
  function closeViewer(): void {
    const i = viewing;
    viewing = null;
    if (i !== null) grid?.querySelectorAll<HTMLElement>("button.open")[i]?.focus();
  }

  onMount(() => void session.run());
  onDestroy(() => session.dispose());
</script>

<section class="search">
  <PageHeader title={$tr("search.title")} description={$tr("search.description")} />

  <Card>
    <form role="search" aria-label={$tr("search.form.label")} onsubmit={(e) => { e.preventDefault(); session.update($state.snapshot(form), true); }}>
      <div class="field wide">
        <label for="s-text">{$tr("search.text.label")}</label>
        <input id="s-text" type="search" value={form.text} autocomplete="off" spellcheck="false" aria-describedby="s-hint"
          oninput={(e) => change({ text: e.currentTarget.value }, false)} />
        <p id="s-hint" class="hint">{$tr("search.text.hint")}</p>
      </div>
      <div class="field">
        <label for="s-kind">{$tr("search.kind.label")}</label>
        <select id="s-kind" value={form.kind} onchange={(e) => change({ kind: e.currentTarget.value as SearchForm["kind"] }, true)}>
          <option value="">{$tr("search.kind.all")}</option>
          {#each SEARCH_KIND_CODES as k (k)}<option value={k}>{kindLabel(k)}</option>{/each}
        </select>
      </div>
      <div class="field">
        <label for="s-cam">{$tr("search.camera.label")}</label>
        <select id="s-cam" value={form.camera} onchange={(e) => change({ camera: e.currentTarget.value as SearchForm["camera"] }, true)}>
          <option value="">{$tr("search.camera.any")}</option>
          <option value="yes">{$tr("search.camera.yes")}</option>
          <option value="no">{$tr("search.camera.no")}</option>
        </select>
      </div>
      <div class="field">
        <label for="s-from">{$tr("search.from.label")}</label>
        <input id="s-from" type="date" value={form.from} max={form.to || undefined} onchange={(e) => change({ from: e.currentTarget.value }, true)} />
      </div>
      <div class="field">
        <label for="s-to">{$tr("search.to.label")}</label>
        <input id="s-to" type="date" value={form.to} min={form.from || undefined} onchange={(e) => change({ to: e.currentTarget.value }, true)} />
      </div>
      <div class="reset"><Button size="sm" disabled={isEmptyForm(form)} onclick={reset}>{$tr("search.reset")}</Button></div>
    </form>
  </Card>

  <LiveRegion message={status} />

  {#if view.phase === "error"}
    <Banner tone="danger" role="alert"><p>{$tr("search.error.body")}</p>
      {#snippet actions()}<Button onclick={() => void session.run()}>{$tr("common.retry")}</Button>{/snippet}
    </Banner>
  {:else if view.phase === "no_library"}
    <Banner tone="info"><p>{$tr("search.nolib.body")}</p></Banner>
  {:else if view.phase === "loading" && view.hits.length === 0}
    <p role="status">{$tr("common.loading")}</p>
  {:else}
    <div class="top">
      <p class="status" aria-hidden="true">{status}</p>
      {#if view.hits.length > 0}
        <div class="sort">
          <label for="s-sort">{$tr("search.sort.label")}</label>
          <select id="s-sort" value={form.sort} onchange={(e) => change({ sort: e.currentTarget.value as SearchForm["sort"] }, true)}>
            {#each SEARCH_SORT_CODES as s (s)}<option value={s}>{$tr(`search.sort.${s}`)}</option>{/each}
          </select>
        </div>
      {/if}
    </div>
    {#if view.hits.length > 0}
      <ul class="grid" bind:this={grid} aria-label={$tr("search.results.label")}>
        {#each view.hits as h, i (h.asset)}
          <li class="hit">
            <button type="button" class="open" aria-haspopup="dialog" aria-label={$tr("search.view.open", { name: h.name }) + (errs[h.asset] ? `. ${explain(errs[h.asset]!)}` : "")} onclick={() => (viewing = i)}>
              <span class="img"><Thumb id={h.asset} generated onerror={(c) => { errs[h.asset] = c; }} /></span>
              <span class="name" title={h.name}>{h.name}</span>
            </button>
            <span class="meta">{fmt.date(h.takenAt * 1000)} · {fmt.bytes(h.bytes)}</span>
            {#if h.kinds.length > 0}
              <span class="kinds">{#each h.kinds.slice(0, 2) as k (k)}<Badge label={kindLabel(k)} />{/each}</span>
            {/if}
          </li>
        {/each}
      </ul>
      {#if view.more}
        <div class="more"><Button disabled={view.loadingMore} onclick={() => void session.loadMore()}><Icon name="chevron" />{$tr("search.more")}</Button></div>
      {/if}
    {/if}
  {/if}
  <SearchViewer bridge={b} hits={view.hits} index={viewing} {kindLabel} onMove={(i) => (viewing = i)} onClose={closeViewer} />
</section>

<style>
  form { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: var(--space-3) var(--space-4); align-items: end; }
  .field { display: grid; gap: var(--space-1); min-inline-size: 0; }
  .field.wide { grid-column: 1 / -1; }
  .field label { font-size: var(--fs-sm); }
  .hint { margin: 0; color: var(--c-text-muted); font-size: var(--fs-xs); }
  .field label { font-weight: var(--fw-semibold); }
  input, select {
    min-block-size: var(--target-min); padding: var(--space-1) var(--space-3); font: inherit; color: var(--c-text);
    background: var(--c-surface); border: var(--border-width) solid var(--c-border-strong); border-radius: var(--radius-sm);
    inline-size: 100%; min-inline-size: 0; box-sizing: border-box;
  }
  input:focus-visible, select:focus-visible { outline: var(--focus-width) solid var(--c-focus); outline-offset: var(--focus-offset); }
  .reset { display: flex; align-items: end; }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); margin: var(--space-4) 0 var(--space-3); }
  .sort { display: flex; align-items: center; gap: var(--space-2); min-inline-size: 0; }
  .sort label { flex: none; font-size: var(--fs-sm); font-weight: var(--fw-semibold); }
  .status { margin: 0; color: var(--c-text-muted); font-size: var(--fs-sm); }
  .grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: var(--space-4) var(--space-3); }
  .hit { display: grid; gap: var(--space-1); min-inline-size: 0; align-content: start; }
  .open { display: grid; gap: var(--space-1); min-inline-size: 0; padding: 0; border: 0; border-radius: var(--radius-md); background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
  .open:focus-visible { outline: var(--focus-width) solid var(--c-focus); outline-offset: var(--focus-offset); }
  .open:hover .name { text-decoration: underline; }
  .img { display: block; aspect-ratio: 1 / 1; border-radius: var(--radius-md); overflow: hidden; background: var(--c-surface-sunken); }
  .name { font-size: var(--fs-sm); font-weight: var(--fw-medium); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta { color: var(--c-text-muted); font-size: var(--fs-xs); font-variant-numeric: var(--num); }
  .kinds { display: flex; flex-wrap: wrap; gap: var(--space-1); }
  .more { display: flex; justify-content: center; margin-block-start: var(--space-5); }
  </style>
