<!-- Stor visning av ett søketreff: bilde på mørk scene, metadata under, og Forrige/Neste gjennom treffene som er hentet.
     Bare visning (ingen sletting, se Search.svelte). Knappene er eneste vei videre; ingen nye hurtigtaster ut over dialogens Esc.
     Forrige/Neste i endene er `aria-disabled`, ikke `disabled`, så fokus ikke forsvinner. Miniatyren er 256 px; det er det kjernen gir. -->
<script lang="ts">
  import type { CoreBridge } from "../bridge/core-bridge";
  import type { SearchHit, SearchKindCode } from "../bridge/types-search";
  import { Badge, Button, LiveRegion } from "../lib";
  import Thumb from "../lib/components/Thumb.svelte";
  import { fmt, tr } from "../lib/i18n";
  import { navigate } from "../router";
  import { reviewRoute } from "./searchFlow";

  interface Props {
    bridge: CoreBridge;
    hits: readonly SearchHit[];
    /** Plassen til bildet som vises, eller null når visningen er lukket. */
    index: number | null;
    kindLabel: (k: SearchKindCode) => string;
    onMove: (index: number) => void;
    onClose: () => void;
  }
  let { bridge, hits, index, kindLabel, onMove, onClose }: Props = $props();

  let dlg: HTMLDialogElement | undefined = $state();
  let moved = $state(false);
  const hit = $derived(index === null ? null : (hits[index] ?? null));
  const position = $derived(index === null ? "" : $tr("search.view.position", { n: index + 1, total: hits.length }));

  $effect(() => {
    if (!dlg) return;
    if (hit && !dlg.open) { moved = false; dlg.showModal(); }
    else if (!hit && dlg.open) dlg.close();
  });
  // «Se i Gjennomgang»: oppslaget skjer først når brukeren ber om det. Svar for et bilde som ikke lenger vises, forkastes.
  let looking = $state(false);
  let note = $state<"none" | "failed" | null>(null);
  const noteText = $derived(note === "none" ? $tr("search.view.review.none") : note === "failed" ? $tr("search.view.review.failed") : "");
  $effect(() => { void hit?.asset; note = null; looking = false; });
  async function toReview(h: SearchHit): Promise<void> {
    if (looking) return;
    looking = true;
    note = null;
    try {
      const r = await reviewRoute(bridge, h);
      if (hit?.asset !== h.asset) return;
      if (r) { navigate(r); return; }
      note = "none";
    } catch {
      if (hit?.asset === h.asset) note = "failed";
    }
    looking = false;
  }
  const go = (d: 1 | -1): void => { if (index !== null) { moved = true; onMove(index + d); } };
</script>

<dialog bind:this={dlg} aria-labelledby="sv-t" onclose={onClose}>
  {#if hit && index !== null}
    <div class="stage">{#key hit.asset}<Thumb id={hit.asset} alt={hit.name} fit="contain" />{/key}</div>
    <div class="info">
      <h2 id="sv-t">{hit.name}</h2>
      {#if hit.folder}<p class="muted">{$tr("group.detail.folder", { folder: hit.folder })}</p>{/if}
      <p>{$tr("group.detail.taken", { date: fmt.date(hit.takenAt * 1000) })} · {fmt.bytes(hit.bytes)}{#if hit.width > 0 && hit.height > 0}&nbsp;· {$tr("group.detail.res", { w: fmt.number(hit.width), h: fmt.number(hit.height) })}{/if}</p>
      {#if hit.kinds.length > 0}<div class="kinds">{#each hit.kinds as k (k)}<Badge label={kindLabel(k)} />{/each}
          <Button size="sm" ariaDisabled={looking} onclick={() => void toReview(hit)}>{$tr("search.view.review")}</Button>
        </div>
        <p role="status">{noteText}</p>
      {/if}
    </div>
    <div class="actions">
      <Button ariaDisabled={index === 0} onclick={() => go(-1)}>{$tr("search.view.prev")}</Button>
      <Button ariaDisabled={index >= hits.length - 1} onclick={() => go(1)}>{$tr("search.view.next")}</Button>
      <span class="muted pos">{position}</span>
      <Button variant="primary" onclick={() => dlg?.close()}>{$tr("common.close")}</Button>
    </div>
    <LiveRegion message={moved ? `${hit.name}. ${position}` : ""} />
  {/if}
</dialog>

<style>
  dialog { box-sizing: border-box; inline-size: min(60rem, calc(100vw - 1.5rem)); max-inline-size: none; max-block-size: calc(100dvh - 1.5rem); padding: 0; overflow: auto; border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-lg); background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow-pop); }
  dialog::backdrop { background: var(--c-scrim); }
  /* Nøytral, mørk flate i begge moduser, som i gruppevisningen. */
  .stage { block-size: clamp(12rem, min(56svh, 80vw), 40rem); padding: var(--space-2); background: var(--c-stage); color: var(--c-stage-text); --c-well: var(--c-stage); --c-text-muted: var(--c-stage-muted); --photo-outline: none; }
  .info { display: grid; gap: var(--space-1); padding: var(--space-4) var(--space-4) 0; }
  h2 { margin: 0; font-size: var(--fs-lg); overflow-wrap: anywhere; }
  p:empty { display: none; }
  p { margin: 0; font-size: var(--fs-sm); overflow-wrap: anywhere; font-variant-numeric: var(--num); }
  .muted { color: var(--c-text-muted); }
  .kinds { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); padding: var(--space-4); }
  .pos { margin-inline-end: auto; font-size: var(--fs-sm); font-variant-numeric: var(--num); }
</style>
