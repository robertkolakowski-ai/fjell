<!-- Tall som teller opp ved første visning (V2 2.5). Sluttverdien er alltid i en skjult kopi for hjelpemidler;
     den synlige kopien er aria-hidden og animeres bare hvis bevegelse er tillatt og tallet ikke er vist før (`id`). -->
<script lang="ts">
  import { countUp } from "../countUp";
  interface Props {
    value: number;
    /** Stabil nøkkel: samme nøkkel teller bare opp første gang i en økt. */
    id: string;
    format?: (n: number) => string;
  }
  let { value, id, format = (n: number) => String(n) }: Props = $props();
</script>

<span class="cu"><span class="sr">{format(value)}</span><span aria-hidden="true" use:countUp={{ value, key: id, format }}>{format(value)}</span></span>

<style>
  .cu { font-variant-numeric: var(--num); }
  .sr { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
