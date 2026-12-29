<!-- Forklaring som kan åpnes: nettleserens egen <details>, så tastatur og skjermleser virker uten egen kode.
     Lukket som standard. Brukes bare til utfyllende stoff: personvern, sky og sletting skal alltid stå synlig. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    children: Snippet;
  }
  let { label, children }: Props = $props();
</script>

<details>
  <summary>{label}</summary>
  <div class="inner">{@render children()}</div>
</details>

<style>
  details { border-block-start: var(--border-width) solid var(--c-border-subtle); min-inline-size: 0; }
  summary { min-block-size: var(--target-min); padding-block: var(--space-2); box-sizing: border-box; font-size: var(--fs-sm); font-weight: var(--fw-semibold); cursor: pointer; border-radius: var(--radius-sm); }
  .inner { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); padding-block-end: var(--space-2); }
  .inner :global(p) { margin: 0; }
</style>
