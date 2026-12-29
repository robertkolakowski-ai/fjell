<!-- Kategorivalg øverst i Gjennomgang (Rydd fase B): én lenke per kategori med ikon, navn og antall. Hver kategori er en egen rute,
     så dette er navigasjon (nav + aria-current), ikke ARIA-faner. Tall kommer fra getState().perKind; uten tall vises bare navnene. -->
<script lang="ts">
  import { KIND_CODES, type KindCode, type KindSummary } from "../../bridge/types";
  import { formatHash } from "../../router";
  import { tr } from "../i18n";
  import Icon, { type IconName } from "./Icon.svelte";

  interface Props {
    current: KindCode | null;
    stats: readonly KindSummary[] | null;
  }
  let { current, stats }: Props = $props();

  const ICON = { exact_dup: "duplicate", visual_dup: "similar", blurry: "blurry", screenshot: "screenshot", series: "compare", rule: "rules" } as const satisfies Record<KindCode, IconName>;
  const NAME = {
    exact_dup: "home.cat.exact_dup", visual_dup: "home.cat.visual_dup", blurry: "home.cat.blurry",
    screenshot: "home.cat.screenshot", series: "home.cat.series", rule: "home.cat.rule",
  } as const satisfies Record<KindCode, string>;
  const countOf = (k: KindCode): number | null => stats?.find((x) => x.kind === k)?.count ?? null;
</script>

<nav class="tabs" aria-label={$tr("review.tabs.label")}>
  <ul>
    {#each KIND_CODES as k (k)}
      {@const n = countOf(k)}
      <li>
        <a href={formatHash({ name: "review", kind: k })} class:on={k === current} aria-current={k === current ? "page" : undefined}>
          <Icon name={ICON[k]} />
          <span class="name">{$tr(NAME[k])}</span>
          {#if n !== null}<span class="n">{n}</span>{/if}
        </a>
      </li>
    {/each}
  </ul>
</nav>

<style>
  .tabs { container-type: inline-size; margin-block-end: var(--space-4); }
  ul { display: flex; flex-wrap: wrap; gap: var(--space-1); margin: 0; padding: 0; list-style: none; }
  a { display: inline-flex; align-items: center; gap: 0.375rem; min-block-size: var(--target-min); padding: 0 var(--space-3); white-space: nowrap; border: var(--border-width) solid var(--c-border-subtle); border-radius: var(--radius-pill); background: var(--c-surface); color: var(--c-text); font-weight: var(--fw-semibold); font-size: var(--fs-sm); text-decoration: none; }
  a:hover { background: var(--c-surface-hover); }
  a:focus-visible { outline: var(--focus-width) solid var(--c-focus); outline-offset: var(--focus-offset); }
  a.on { background: var(--c-accent); border-color: var(--c-accent); color: var(--c-on-accent); }
  a :global(.icon) { inline-size: 1.125rem; block-size: 1.125rem; flex: none; }
  .n { padding: 0 var(--space-2); border-radius: var(--radius-pill); background: var(--c-badge-bg); color: var(--c-badge-text); font-size: var(--fs-xs); font-variant-numeric: var(--num); }
  a.on .n { background: rgb(255 255 255 / 0.2); color: var(--c-on-accent); }
  /* Smale vinduer: tre like brede felt per rad med ikon og antall over navnet, så alle valgene synes uten sidelengs rulling. */
  @container (max-width: 40rem) {
    ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.75rem), 1fr)); }
    a { box-sizing: border-box; inline-size: 100%; block-size: 100%; flex-wrap: wrap; align-content: center; justify-content: center; gap: 0 0.375rem; padding: var(--space-1); border-radius: var(--radius-md); font-size: var(--fs-xs); line-height: 1.25; text-align: center; white-space: normal; }
    .name { order: 1; flex: 1 0 100%; min-inline-size: 0; overflow-wrap: anywhere; }
  }
  @media (forced-colors: active) {
    /* Valgt kategori: ramme, innvendig ramme og understreking (ikke fyllfarge), så tilstanden ikke hviler på farge og teksten alltid har Canvas bak seg. */
    a { border-color: ButtonText; background: Canvas; color: ButtonText; }
    a.on { border-color: Highlight; outline: 2px solid Highlight; outline-offset: -5px; text-decoration: underline; text-underline-offset: 0.2em; }
    .n { border: var(--border-width) solid currentColor; background: transparent; color: inherit; }
  }
</style>
