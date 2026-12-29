<!-- Fast bunnlinje: primærhandling med sum, f.eks. «Flytt 87 til papirkurv (1,2 GB)».
     Hele teksten kommer ferdig formatert fra i18n. Teksten bryter til flere linjer og knappen vokser (norsk +30 %).
     Ny sum annonseres via LiveRegion med 300 ms demping. Egen avstandsholder hindrer at innhold skjules. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "./Button.svelte";
  import LiveRegion from "./LiveRegion.svelte";

  interface Props {
    /** Handlingsteksten, også tilgjengelig navn. */
    label: string;
    disabled?: boolean;
    onclick?: (e: MouseEvent) => void;
    /** Valgfri tekst som annonseres når summen endres (default: label). */
    announce?: string;
    /** Sekundære handlinger (f.eks. «Angre», «Velg alle»), vises før primærknappen. */
    secondary?: Snippet;
    ariaLabel?: string;
    /** Sperret med forklaring (aria-disabled + aria-describedby), ikke skjult: knappen kan fokuseres. Ingenting annonseres som mulig. */
    blocked?: boolean;
    describedby?: string;
  }
  let { label, disabled = false, onclick, announce, secondary, ariaLabel, blocked = false, describedby }: Props = $props();
  // Bunnlinjen er fixed og vokser ved lang tekst, 200 % skalering og stor skrift. Avstandsholderen følger den målte høyden
  // (ellers dekker linjen siste rad: UX-6, e2e/herding.spec.ts). Minimum er den gamle faste verdien.
  let barHeight = $state(0);
  let viewHeight = $state(0);
  // Ved stor skrift/200 % i et lavt vindu kan en fast bunnlinje ta over halve vinduet og skjule innholdet (WCAG 1.4.10, 2.4.11).
  // Da legges den i vanlig flyt etter innholdet. Hysterese (40 % inn, 30 % ut) hindrer flimring rundt grensen.
  let inFlow = $state(false);
  $effect(() => {
    if (barHeight <= 0 || viewHeight <= 0) return;
    const share = barHeight / viewHeight;
    if (!inFlow && share > 0.4) inFlow = true;
    else if (inFlow && share < 0.3) inFlow = false;
  });
</script>

<svelte:window bind:innerHeight={viewHeight} />
<div class="spacer" class:off={inFlow} aria-hidden="true" style:block-size={barHeight > 0 ? `${barHeight}px` : undefined}></div>
<div class="bar" class:flow={inFlow} role="region" aria-label={ariaLabel} bind:offsetHeight={barHeight}>
  <div class="inner">
    {#if secondary}<div class="sec">{@render secondary()}</div>{/if}
    <div class="primary">
      <Button variant="primary" {disabled} {onclick} ariaDisabled={blocked} ariaDescribedby={blocked ? describedby : undefined}>{label}</Button>
    </div>
  </div>
  <LiveRegion message={disabled || blocked ? "" : (announce ?? label)} delay={300} />
</div>

<style>
  .spacer { block-size: calc(var(--target-min) + var(--space-5) * 2 + var(--space-5)); }
  .bar {
    position: fixed;
    inset-inline: var(--shell-inset) 0; /* står til høyre for sidemenyen */
    inset-block-end: 0;
    z-index: 10;
    padding: var(--space-3) var(--gutter) calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
    background: var(--c-surface-raised);
    border-block-start: var(--border-width) solid var(--c-border-subtle);
    box-shadow: var(--shadow-lg);
  }
  .inner {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    justify-content: flex-end;
    gap: var(--space-3);
    /* Skjermen kan sette bredde og marg, så knappene følger innholdets kanter. */
    max-inline-size: var(--bar-w, var(--w-content));
    margin-inline: var(--bar-margin, auto);
  }
  .spacer.off { display: none; }
  .bar.flow { position: static; box-shadow: none; margin-block-start: var(--space-4); }
  .sec { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-inline-end: auto; }
  .primary { flex: 0 1 auto; display: flex; min-inline-size: min(100%, 14rem); }
  .primary :global(.btn) { flex: 1; }
  @media (max-width: 36rem) { .primary { flex: 1 1 100%; } }
</style>
