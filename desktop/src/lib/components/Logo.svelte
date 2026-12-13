<!-- Merkesymbol (Rydd, docs/design/RYDD.md): to fjelltopper, den bakerste forskjøvet opp til høyre og halvt gjennomsiktig.
     Leses som «fjell» og som to bilder bak hverandre. Tegnes i currentColor (aksent i sidemenyen). Dekorativ: navnet står i
     ordmerket ved siden av. Kilde: docs/design/merke/. -->
<script lang="ts">
  interface Props { size?: number }
  let { size = 24 }: Props = $props();
</script>

<svg class="logo" width={size} height={size} viewBox="4 4.5 32 32" aria-hidden="true" focusable="false" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">
  <path d="M14 29 24 12l10 17z" fill-opacity="0.5" stroke-opacity="0.5" />
  <path d="M6 29 16 14l10 15z" />
</svg>

<style>
  .logo { flex: none; overflow: visible; }
</style>
