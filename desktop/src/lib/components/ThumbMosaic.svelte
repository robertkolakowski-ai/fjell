<!-- Forsidebilder for et kategorikort: kollasje (1 stort + 2 små, eller 2 × 2, 4 px mellom) eller overlappende stabel.
     Rent dekor (aria-hidden): kortet rundt bærer navnet. Bildene hentes lazy via Thumb. «+N» på siste rute når flere finnes. -->
<script lang="ts">
  import Thumb from "./Thumb.svelte";

  interface Props {
    ids: number[];
    /** Totalt antall bilder i kategorien (for «+N»). */
    total?: number;
    variant?: "collage" | "stack";
  }
  let { ids, total = 0, variant = "collage" }: Props = $props();
  const more = $derived(Math.max(0, total - ids.length));
</script>

<span class="mosaic {variant}" data-n={ids.length} aria-hidden="true">
  {#each ids as id, i (id)}
    <span class="cell" style:--n={i}>
      <Thumb {id} size="sm" />
      {#if more > 0 && i === ids.length - 1}<span class="more">+{more}</span>{/if}
    </span>
  {/each}
</span>

<style>
  .mosaic { display: block; }
  .collage { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 1fr; gap: var(--thumb-gap); aspect-ratio: 16 / 10; background: var(--c-well); border-radius: var(--radius-xs); overflow: hidden; }
  .cell { position: relative; display: block; min-inline-size: 0; min-block-size: 0; overflow: hidden; background: var(--c-well); }
  .collage[data-n="1"] .cell { grid-column: 1 / -1; grid-row: 1 / -1; }
  .collage[data-n="3"] .cell:first-child { grid-row: 1 / 3; }
  .collage[data-n="2"] .cell { grid-row: 1 / -1; }
  .more { position: absolute; inset-block-end: var(--space-1); inset-inline-end: var(--space-1); padding: var(--space-0) var(--space-2); border-radius: var(--radius-pill); background: var(--c-inverse-bg); color: var(--c-inverse-text); font-size: var(--fs-xs); font-weight: var(--fw-semibold); font-variant-numeric: var(--num); }
  .stack { display: flex; padding-inline-end: var(--space-6); }
  .stack .cell { flex: none; inline-size: 5rem; block-size: 3.75rem; margin-inline-end: calc(var(--space-6) * -1); border: 2px solid var(--c-surface); border-radius: var(--radius-sm); }
  @media (forced-colors: active) { .more { background: Canvas; color: CanvasText; border: 1px solid CanvasText; } .stack .cell { border-color: Canvas; } }
</style>
