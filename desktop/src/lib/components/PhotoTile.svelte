<!-- Bildefliste i rutenett. En knapp med aria-pressed (valgt / ikke valgt). Tilgjengelig navn er metadata
     (a11y.photo.*), ikke bildebeskrivelse (ingen ML i MVP). Valgt = hake + tykk kant, ikke bare farge.
     Maks 2 merker. «Beste» er eget merke med tekst. Ingen kobling til bridge: src, tekster og tilstand kommer inn som props. -->
<script lang="ts">
  import Badge from "./Badge.svelte";
  import { tr } from "../i18n";
  import Thumb from "./Thumb.svelte";

  interface Props {
    /** Full tilgjengelig etikett, f.eks. «Bilde 3 av 12. Tatt 14. juli 2025. 3,2 MB. Uskarpt 82 %.» */
    label: string;
    src?: string;
    /** Bilde-id (`asset`): viser miniatyr via bridge (lazy, med skeleton og forklart feil). Har `src` forrang. */
    thumbId?: number;
    selected?: boolean;
    /** Hindrer valg (f.eks. keeper, beskyttet bilde). Tilstanden er synlig som tekst via lockedLabel. */
    disabled?: boolean;
    onToggle?: (selected: boolean) => void;
    /** Begrunnelsesmerker (maks 2 vises). */
    badges?: { label: string; tone?: "neutral" | "warn" }[];
    /** Tekst for «Beste»-markering, f.eks. «Beste». */
    bestLabel?: string;
    /** Tett rutenett (Gjennomgang): ingen ramme eller padding rundt flisen, begrunnelsesmerke nede til venstre på bildet, avkryssing oppe til høyre ved hover/fokus/valgt. */
    dense?: boolean;
  }
  let { label, src, thumbId, selected = false, disabled = false, onToggle, badges = [], bestLabel, dense = false }: Props = $props();
  let thumbErr: string | null = $state(null);
  const KNOWN = ["unavailable", "cloud_placeholder", "corrupt", "not_found", "no_library"];
  /** Forklaringen tegnes som generert innhold i flisen (ikke tekstnode, ellers krever WCAG 2.5.3 at hele den synlige teksten står i navnet i riktig rekkefølge); navnet bærer den for hjelpemidler. */
  const explainErr = (code: string): string => $tr(`thumb.error.${KNOWN.includes(code) ? code : "unavailable"}` as "thumb.error.unavailable");
</script>

<button class="tile" class:dense class:selected type="button" aria-pressed={selected} aria-label={thumbErr ? `${label} ${explainErr(thumbErr)}` : label} {disabled} onclick={() => onToggle?.(!selected)}>
  <span class="img">
    {#if src}<img {src} alt="" loading="lazy" decoding="async" />{:else if thumbId !== undefined}<Thumb id={thumbId} generated onerror={(c) => (thumbErr = c)} />{:else}<span class="ph" aria-hidden="true"></span>{/if}
    {#if selected || dense}
      <svg class="check" class:off={!selected} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" /><path d="M6.5 12.5l3.8 3.8 7.2-7.6" /></svg>
    {/if}
    {#if dense && (bestLabel || badges.length)}
      <span class="onimg" aria-hidden="true">
        {#if bestLabel}<Badge label={bestLabel} />{/if}
        {#each badges.slice(0, 1) as b (b.label)}<Badge label={b.label} tone={b.tone} />{/each}
      </span>
    {/if}
  </span>
  {#if !dense && (bestLabel || badges.length)}
    <span class="meta" aria-hidden="true">
      {#if bestLabel}<Badge label={bestLabel} />{/if}
      {#each badges.slice(0, 2) as b (b.label)}<Badge label={b.label} tone={b.tone} />{/each}
    </span>
  {/if}
</button>

<style>
  .tile {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    inline-size: 100%;
    min-inline-size: 0;
    padding: var(--space-1);
    border: var(--border-width) solid transparent; /* synlig i høykontrast */
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--c-text);
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out);
  }
  .tile:hover:not(:disabled) { background: var(--c-surface-hover); }
  .tile:active:not(:disabled) { transform: scale(0.99); }
  /* Valgt = 2 px aksentring rundt bildet + hake (aldri farget bakgrunn bak bildet). */
  .tile.selected { border: 2px solid var(--c-selected); padding: calc(var(--space-1) - 1px); }
  .tile:disabled { cursor: not-allowed; }
  .img {
    position: relative;
    display: block;
    aspect-ratio: 4 / 3;
    border-radius: var(--radius-xs);
    overflow: hidden;
    background: var(--c-well);
  }
  .img::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: var(--photo-outline); pointer-events: none; }
  img, .ph { inline-size: 100%; block-size: 100%; object-fit: cover; display: block; }
  .ph { background: var(--c-well); }
  .check { position: absolute; inset-block-start: var(--space-2); inset-inline-end: var(--space-2); inline-size: 1.75rem; block-size: 1.75rem; }
  .check circle { fill: var(--c-selected); stroke: var(--c-surface-raised); stroke-width: 1.5; }
  .check path { fill: none; stroke: var(--c-on-accent); stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
  /* Tett variant (V2 del 3, Gjennomgang): bildet er flisen. Valgt = 3 px aksentring innover + hake; hake vises ved hover/fokus. */
  .tile.dense { gap: 0; padding: 0; border: var(--border-width) solid transparent; /* synlig i høykontrast */ border-radius: var(--radius-xs); }
  .tile.dense:hover:not(:disabled) { background: transparent; }
  .tile.dense:active:not(:disabled) { transform: none; }
  .tile.dense.selected { border: var(--border-width) solid transparent; padding: 0; }
  .dense .img { border-radius: var(--radius-xs); }
  .dense.selected .img::after { box-shadow: inset 0 0 0 3px var(--c-selected); }
  .dense .check { transition: opacity var(--dur-1) var(--ease-out); }
  .dense .check.off { opacity: 0; }
  .dense:hover:not(:disabled) .check.off, .dense:focus-visible .check.off { opacity: 1; }
  .dense .check.off circle { fill: var(--c-inverse-bg); fill-opacity: 0.55; stroke: var(--c-inverse-text); }
  .dense .check.off path { stroke: var(--c-inverse-text); stroke-opacity: 0.8; }
  .onimg { position: absolute; inset-block-end: var(--space-1); inset-inline-start: var(--space-1); inset-inline-end: var(--space-1); display: flex; flex-wrap: wrap; gap: var(--space-1); min-inline-size: 0; pointer-events: none; }
  .meta { display: flex; flex-wrap: wrap; gap: var(--space-1); min-inline-size: 0; }
  @media (forced-colors: active) {
    .tile.selected { border-color: Highlight; }
    .check circle { fill: Highlight; stroke: Canvas; }
    .check path { stroke: HighlightText; }
    .dense.selected .img { outline: 3px solid Highlight; outline-offset: -3px; }
    .dense .check.off circle { fill: Canvas; stroke: CanvasText; fill-opacity: 1; }
    .dense .check.off path { stroke: CanvasText; }
  }
</style>
