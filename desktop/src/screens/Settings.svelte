<!-- Innstillinger (UX-5/6): språk (nb, en eller følg Windows), papirkurvfrist (liste), karantenemappe (info) og standard for
     «Tøm» (info). Ingen skyvebrytere (unntak: «Sjekk automatisk ved oppstart» i Oppdateringer), ingen lyd- eller varselvalg (ikke bygget). Tilstand i settingsState.ts, flyt i settingsFlow.ts.
     Språkvalget lagres i nettleserlagring av i18n-runtime (ikke i skallet) inntil skallet får egen innstillingslagring. -->
<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { CoreBridge } from "../bridge/core-bridge";
  import { useBridge } from "../context";
  import { Banner, Button, Card, LiveRegion, PageHeader, SegmentedControl } from "../lib";
  import { getLanguage, setLanguage, tr } from "../lib/i18n";
  import { formatHash } from "../router";
  import SettingsBackup from "./SettingsBackup.svelte";
  import SettingsDiagnostics from "./SettingsDiagnostics.svelte";
  import SettingsFaces from "./SettingsFaces.svelte";
  import SettingsIndexing from "./SettingsIndexing.svelte";
  import SettingsProtections from "./SettingsProtections.svelte";
  import SettingsSensitivity from "./SettingsSensitivity.svelte";
  import SettingsSmart from "./SettingsSmart.svelte";
  import UpdateSection from "./UpdateSection.svelte";
  import { SettingsSession } from "./settingsFlow";
  import { initialSettings, LANGUAGE_CHOICES, trashDayOptions, type LanguageChoice, type SettingsState } from "./settingsState";

  interface Props {
    bridge?: CoreBridge;
  }
  let { bridge }: Props = $props();
  // svelte-ignore state_referenced_locally
  const b = useBridge(bridge);
  const session = new SettingsSession(b, (s) => (view = s));

  let view: SettingsState = $state(initialSettings);
  let lang: string = $state(getLanguage());
  // Tellere for Personer og Regler (de lever under Innstillinger fra V3). Ingen teller hvis oversikten ikke kan leses.
  let peopleCount = $state<number | null>(null);
  let rulesActive = $state<number | null>(null);
  const SECTIONS = ["general", "suggest", "people", "data", "updates"] as const;
  type Section = (typeof SECTIONS)[number];
  const sectionKey = {
    general: "settings.section.general", suggest: "settings.section.suggest", people: "settings.section.people",
    data: "settings.section.data", updates: "settings.section.updates",
  } as const satisfies Record<Section, string>;
  /** Hopper til en seksjon uten å røre hashen (hash-ruteren ville tolket en ankerlenke som rutebytte). */
  function jump(s: Section): void {
    const el = document.getElementById(`settings-${s}`);
    if (!el) return;
    const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    el.focus({ preventScroll: true });
  }
  const langKey = {
    system: "setting.language.system", nb: "setting.language.nb", en: "setting.language.en",
  } as const satisfies Record<LanguageChoice, string>;

  const cur = $derived(view.settings);
  const announce = $derived(view.saved ? $tr("settings.saved") : view.saveFailed ? $tr("settings.error") : "");

  const langOptions = $derived(LANGUAGE_CHOICES.map((c) => ({ value: c, label: $tr(langKey[c]) })));
  const daysOptions = $derived(cur ? trashDayOptions(cur.trashDays).map((d) => ({ value: String(d), label: $tr("setting.trash.days.value", { days: d }) })) : []);

  function pick(v: string): void {
    const c = v as LanguageChoice;
    lang = c;
    setLanguage(c);
  }
  onMount(() => {
    void session.load();
    void b.getDashboard().then((d) => { peopleCount = d.peopleCount; rulesActive = d.rulesActive; }).catch(() => undefined);
  });
  onDestroy(() => session.dispose());
</script>

<section class="settings">
  <PageHeader title={$tr("settings.title")} />
  <LiveRegion message={announce} />

  {#if view.phase === "loading"}
    <p role="status" class="state">{$tr("common.loading")}</p>
  {:else if view.phase === "error"}
    <Banner tone="danger" role="alert">
      {$tr("settings.error")}
      {#snippet actions()}
        <Button onclick={() => { session.send({ type: "reload" }); void session.load(); }}>{$tr("common.retry")}</Button>
      {/snippet}
    </Banner>
  {/if}

  <nav class="jump" aria-label={$tr("settings.sections.label")}>
    <ul>
      {#each SECTIONS as s (s)}
        <li><button type="button" onclick={() => jump(s)}>{$tr(sectionKey[s])}</button></li>
      {/each}
    </ul>
  </nav>

  <h2 id="settings-general" class="group-title" tabindex="-1">{$tr("settings.section.general")}</h2>
  <div class="grid">
    <Card heading={$tr("setting.language")}>
      <div class="body">
        <SegmentedControl name="lang" options={langOptions} value={lang} onchange={pick} ariaLabel={$tr("setting.language")} ariaDescribedby="lang-note" />
        <p id="lang-note" class="muted">{$tr("settings.language.note")}</p>
      </div>
    </Card>

    {#if cur}
      <Card heading={$tr("setting.trash.days")}>
        <div class="body">
          <SegmentedControl name="days" options={daysOptions} value={String(cur.trashDays)} disabled={view.saving} ariaLabel={$tr("setting.trash.days")} ariaDescribedby="days-note"
            onchange={(v) => void session.setTrashDays(Number(v))} />
          <p id="days-note" class="muted">{$tr("settings.trash.hint")}</p>
          {#if view.saved}<p role="status">{$tr("settings.saved")}</p>{/if}
          {#if view.saveFailed}<p role="alert">{$tr("settings.error")}</p>{/if}
        </div>
      </Card>

      <Card heading={$tr("settings.quarantine.title")}>
        <div class="body">
          <p>{$tr("settings.quarantine.body")}</p>
          {#if cur.quarantineDir}
            <p class="path">{$tr("settings.quarantine.path", { path: cur.quarantineDir })}</p>
          {:else}
            <p class="muted">{$tr("settings.quarantine.none")}</p>
          {/if}
        </div>
      </Card>

      <Card heading={$tr("settings.empty.title")}>
        <div class="body"><p>{$tr("settings.empty.default")}</p></div>
      </Card>
    {/if}

  </div>

  <h2 id="settings-suggest" class="group-title" tabindex="-1">{$tr("settings.section.suggest")}</h2>
  <div class="grid">
    <SettingsSensitivity />
    <SettingsSmart bridge={b} />
    <div class="wide"><SettingsProtections /></div>
    <SettingsIndexing />
  </div>

  <h2 id="settings-people" class="group-title" tabindex="-1">{$tr("settings.section.people")}</h2>
  <div class="grid">
    <Card heading={$tr("nav.people")}>
      <div class="body">
        <p>{$tr("settings.people.body")}</p>
        {#if peopleCount !== null && peopleCount > 0}<p class="muted">{$tr("common.count.people", { count: peopleCount })}</p>{/if}
        <a class="more" href={formatHash({ name: "people" })}>{$tr("settings.people.open")}</a>
      </div>
    </Card>
    <Card heading={$tr("nav.rules")}>
      <div class="body">
        <p>{$tr("settings.rules.body")}</p>
        {#if rulesActive !== null && rulesActive > 0}<p class="muted">{$tr("common.count.rules", { count: rulesActive })}</p>{/if}
        <a class="more" href={formatHash({ name: "rules" })}>{$tr("settings.rules.open")}</a>
      </div>
    </Card>
    <SettingsFaces />
  </div>

  <h2 id="settings-data" class="group-title" tabindex="-1">{$tr("settings.section.data")}</h2>
  <div class="grid">
    <SettingsBackup />
    <SettingsDiagnostics />
  </div>

  <h2 id="settings-updates" class="group-title" tabindex="-1">{$tr("settings.section.updates")}</h2>
  <div class="grid">
    <div class="wide"><UpdateSection bridge={b} /></div>
  </div>
</section>

<style>
  .settings { max-inline-size: var(--w-content); }
  /* Hoppmeny (V3): fem seksjoner som knapper (ikke ankerlenker). Aktiv seksjon spores ikke; menyen er en snarvei, ikke en fane. */
  .jump { margin-block-end: var(--space-5); }
  .jump ul { display: flex; flex-wrap: wrap; gap: var(--space-2); list-style: none; margin: 0; padding: 0; }
  .jump button {
    min-block-size: var(--target-min); padding: 0 var(--space-4); border-radius: var(--radius-pill);
    border: var(--border-width) solid var(--c-border); background: var(--c-surface); color: var(--c-text);
    font: inherit; font-size: var(--fs-sm); font-weight: var(--fw-medium); cursor: pointer;
  }
  .jump button:hover { background: var(--c-surface-hover); }
  .group-title { margin: var(--space-6) 0 var(--space-3); font-size: var(--fs-lg); font-weight: var(--fw-semibold); letter-spacing: var(--ls-snug); scroll-margin-block-start: var(--space-4); }
  .group-title:first-of-type { margin-block-start: 0; }
  .group-title:focus { outline: none; }
  .more { font-weight: var(--fw-semibold); }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); align-items: start; }
  .wide { min-inline-size: 0; }
  @media (min-width: 68.75rem) {
    .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .wide { grid-column: 1 / -1; }
  }
  .body { display: grid; gap: var(--space-2); justify-items: start; }
  .body p { margin: 0; }
  .state { margin: 0 0 var(--space-4); }
  .muted { color: var(--c-text-muted); font-size: var(--fs-sm); }
  .path { overflow-wrap: anywhere; font-family: var(--font-mono); font-size: var(--fs-sm); padding: var(--space-2) var(--space-3); background: var(--c-surface-sunken); border-radius: var(--radius-sm); max-inline-size: 100%; }
</style>
