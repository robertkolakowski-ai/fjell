<!-- Lagringskart: treemap i ren SVG over de største mappene. Flaten er proporsjonal med byte; stripen nederst i hver
     rute viser andelen som kan ryddes (et forslag, aldri frigjort plass). Kartet er informasjon: Gjennomgang har ingen
     mappefilter ennå, så rutene er ikke knapper. Det tilgjengelige alternativet med samme tall er listen «Største mapper»
     i Oversikt (DashboardPanel). Oppsettet regnes i storageMap.ts; ingen biblioteker, ingen nettverk. -->
<script lang="ts">
  import type { FolderStat } from "../bridge/types-v1";
  import { fmt, tr as tx } from "../lib/i18n";
  import { layoutMap } from "./storageMap";

  interface Props { folders: FolderStat[] }
  let { folders }: Props = $props();

  const H = 240;
  let width = $state(640);
  const cells = $derived(layoutMap(folders, Math.max(120, width), H));
  const label = $derived.by(() => {
    const total = folders.reduce((s, f) => s + f.bytes, 0);
    const rec = folders.reduce((s, f) => s + f.reclaimableBytes, 0);
    return $tx("storage.map.label", { count: cells.length, size: fmt.bytes(total), reclaim: fmt.bytes(rec) });
  });
  const GAP = 2;
</script>

{#if cells.length > 0}
  <figure class="map" bind:clientWidth={width} data-testid="storage-map">
    <svg role="img" aria-label={label} viewBox={`0 0 ${Math.max(120, width)} ${H}`} width="100%" height={H} preserveAspectRatio="xMidYMid meet">
      {#each cells as c, i (c.folder.path)}
        {@const x = c.x + GAP / 2} {@const y = c.y + GAP / 2} {@const w = Math.max(0, c.w - GAP)} {@const h = Math.max(0, c.h - GAP)}
        <g data-folder={c.name}>
          <title>{$tx("storage.map.cell", { name: c.name, size: fmt.bytes(c.folder.bytes), reclaim: fmt.bytes(c.folder.reclaimableBytes) })}</title>
          <clipPath id={`sm-${i}`}><rect {x} {y} width={w} height={h} rx="6" /></clipPath>
          <rect class="cell" {x} {y} width={w} height={h} rx="6" />
          <g clip-path={`url(#sm-${i})`}>
            {#if c.share > 0}<rect class="rec" {x} y={y + h - 6} width={w * c.share} height="6" />{/if}
            {#if w >= 64 && h >= 40}
              <text class="name" x={x + 8} y={y + 20}>{c.name}</text>
              <text class="size" x={x + 8} y={y + 38}>{fmt.bytes(c.folder.bytes)}</text>
            {/if}
          </g>
        </g>
      {/each}
    </svg>
    <figcaption class="legend" aria-hidden="true">
      <span><i class="k cell-k"></i>{$tx("storage.legend.total")}</span>
      <span><i class="k rec-k"></i>{$tx("storage.legend.reclaim")}</span>
    </figcaption>
  </figure>
{/if}

<style>
  .map { margin: 0; min-inline-size: 0; }
  svg { display: block; max-inline-size: 100%; }
  .cell { fill: var(--c-accent-subtle); stroke: var(--c-border); stroke-width: 1; }
  .rec { fill: var(--c-accent); }
  .name { fill: var(--c-text); font-size: var(--fs-sm); font-weight: var(--fw-semibold); }
  .size { fill: var(--c-text-muted); font-size: var(--fs-xs); font-variant-numeric: var(--num); }
  .legend { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); margin-block-start: var(--space-2); font-size: var(--fs-xs); color: var(--c-text-muted); }
  .legend span { display: inline-flex; align-items: center; gap: var(--space-1); }
  .k { display: inline-block; inline-size: 1rem; block-size: 0.5rem; border-radius: var(--radius-xs); }
  .cell-k { background: var(--c-accent-subtle); border: var(--border-width) solid var(--c-border); }
  .rec-k { background: var(--c-accent); }
  @media (forced-colors: active) {
    .cell { fill: Canvas; stroke: CanvasText; }
    .rec { fill: Highlight; }
    .name, .size { fill: CanvasText; }
    .cell-k { background: Canvas; border-color: CanvasText; }
    .rec-k { background: Highlight; }
  }
</style>
