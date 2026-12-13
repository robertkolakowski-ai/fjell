<!-- Informert samtykke til skyanalyse (docs/v1/SMARTSOK.md). Sier nøyaktig hva som sendes (nedskalert miniatyr og fast
     instruksjon) og hva som aldri sendes (filnavn, stier, EXIF). «Avbryt» er først i fokusrekkefølgen (trygt valg). Esc avbryter. -->
<script lang="ts">
  import { Button } from "../lib";
  import { tr } from "../lib/i18n";
  import "./sheet.css";

  interface Props {
    open: boolean;
    busy?: boolean;
    limit: number;
    onconfirm: () => void;
    oncancel: () => void;
  }
  let { open, busy = false, limit, onconfirm, oncancel }: Props = $props();
  let sheet: HTMLDialogElement | undefined = $state();
  // «close»-hendelsen etter en programmatisk lukking kommer som egen oppgave og kan treffe et nytt samtykke som er åpnet i
  // mellomtiden. Den regnes derfor ikke som brukerens avbrudd (Esc).
  let closedByCode = false;

  $effect(() => {
    if (!sheet) return;
    if (open && !sheet.open) sheet.showModal();
    else if (!open && sheet.open) {
      closedByCode = true;
      sheet.close();
    }
  });

  function onclose(): void {
    if (closedByCode) {
      closedByCode = false;
      return;
    }
    if (open) oncancel();
  }
</script>

<dialog class="sheet" bind:this={sheet} aria-labelledby="sc-t" aria-describedby="sc-d" {onclose}>
  <div class="sheet-body">
    <h2 id="sc-t">{$tr("smart.consent.title")}</h2>
    <p id="sc-d">{$tr("smart.consent.lead")}</p>
    <ul class="points">
      <li><strong>{$tr("smart.consent.sends.title")}</strong><span>{$tr("smart.consent.sends.body")}</span></li>
      <li><strong>{$tr("smart.consent.never.title")}</strong><span>{$tr("smart.consent.never.body")}</span></li>
      <li><strong>{$tr("smart.consent.stores.title")}</strong><span>{$tr("smart.consent.stores.body")}</span></li>
      <li><strong>{$tr("smart.consent.cost.title")}</strong><span>{$tr("smart.consent.cost.body", { limit })}</span></li>
      <li><strong>{$tr("smart.consent.off.title")}</strong><span>{$tr("smart.consent.off.body")}</span></li>
    </ul>
  </div>
  <div class="sheet-actions">
    <Button disabled={busy} onclick={oncancel}>{$tr("common.cancel")}</Button>
    <Button variant="primary" disabled={busy} onclick={onconfirm}>{$tr("smart.consent.confirm")}</Button>
  </div>
</dialog>

<style>
  .points { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
  .points li { display: grid; gap: var(--space-0); padding-inline-start: var(--space-3); border-inline-start: 3px solid var(--c-border-strong); }
  .points strong { font-weight: var(--fw-semibold); }
  .points span { color: var(--c-text-muted); font-size: var(--fs-sm); }
</style>
