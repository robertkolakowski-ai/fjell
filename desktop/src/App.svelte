<!-- Appskall (M7): hash-ruting, navigasjon, bridge i kontekst. All tekst via t()/$tr. -->
<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { CoreBridge } from "./bridge/core-bridge";
  import { bridge as defaultBridge } from "./bridge/bridge";
  import { isDesktopApp } from "./bridge/runtime";
  import { provideBridge } from "./context";
  import { tr } from "./lib/i18n";
  import { Button, Icon, Logo, NavItem, Sidebar } from "./lib";
  import type { IconName } from "./lib/components/Icon.svelte";
  import { fmt } from "./lib/i18n";
  import type { AppState } from "./bridge/types";
  import type { IntegrityCode } from "./bridge/types-robust";
  import { NAV_ROUTES, navFor, navHash, navigate, route, type NavRoute, type Route } from "./router";
  import Cards from "./screens/Cards.svelte";
  import Group from "./screens/Group.svelte";
  import Help from "./screens/Help.svelte";
  import { helpScreenOf, isHelpKey } from "./screens/helpKeys";
  import Home from "./screens/Home.svelte";
  import People from "./screens/People.svelte";
  import Onboarding from "./screens/Onboarding.svelte";
  import RecoveryMode from "./screens/RecoveryMode.svelte";
  import { shouldShowOnboarding } from "./screens/onboardingGate";
  import Review from "./screens/Review.svelte";
  import Rules from "./screens/Rules.svelte";
  import Search from "./screens/Search.svelte";
  import SeriesCompare from "./screens/SeriesCompare.svelte";
  import Settings from "./screens/Settings.svelte";
  import Trash from "./screens/Trash.svelte";
  import { runStartupCheck } from "./screens/updateFlow";

  /** Overstyr bridge (tester). Standard: createBridge() i bridge/bridge.ts (Tauri hvis til stede, ellers Mock). */
  interface Props { bridge?: CoreBridge }
  let { bridge = defaultBridge }: Props = $props();
  // Bridge er fast for appens levetid; kontekst settes én gang.
  // svelte-ignore state_referenced_locally
  provideBridge(bridge);

  let main: HTMLElement | undefined = $state();
  let helpOpen = $state(false);
  let counts = $state<AppState | null>(null);
  let version = $state("");

  // Tellere og versjon i sidemenyen. Hentes ved start, ved rutebytte og hvert 3. sekund mens vinduet er synlig (billig lesing).
  async function refreshCounts(): Promise<void> {
    try { counts = await bridge.getState(); } catch { /* tellere vises bare når de er kjent */ }
  }
  onMount(() => {
    void refreshCounts();
    void bridge.getAppVersion().then((v) => (version = v)).catch(() => undefined);
    const timer = setInterval(() => { if (!document.hidden) void refreshCounts(); }, 3000);
    return () => clearInterval(timer);
  });
  // Trygg modus: er indeksen ikke hel, vises RecoveryMode i stedet for skjermene (ingen skanning, ingen endringer). Feil ved sjekken
  // sperrer aldri appen (ukjent regnes som hel); sjekken kjører ved start og på «Sjekk på nytt».
  let integrity = $state<IntegrityCode>("ok");
  async function checkIntegrity(): Promise<void> {
    try { integrity = await bridge.checkIntegrity(); } catch { /* ukjent: ikke sperr appen */ }
  }
  onMount(() => void checkIntegrity());
  const pending = $derived(counts ? counts.perKind.reduce((n, k) => n + k.count, 0) : 0);
  const countOf = (n: NavRoute): { count: string | null; label?: string } => {
    const v = n === "review" ? pending : n === "trash" ? (counts?.trashCount ?? 0) : 0;
    const label = $tr("common.count.photos", { count: v });
    return v > 0 ? { count: fmt.number(v), label } : { count: null };
  };
  const iconOf = {
    home: "home", review: "review", search: "search", trash: "trash", settings: "settings",
  } as const satisfies Record<NavRoute, IconName>;

  // Første gang: gå til onboarding fra Hjem. Senere starter (og avbrutt skann) går rett til Hjem.
  onMount(() => {
    void shouldShowOnboarding(bridge, $route).then((yes) => { if (yes) navigate({ name: "onboarding" }); });
  });
  // Stille oppdateringssjekk ved oppstart, bare når «Sjekk automatisk ved oppstart» er på (standard på i appen). Installerer aldri.
  onMount(() => void runStartupCheck(bridge));
  // F1: hurtigtaster for gjeldende skjerm (kortmodus har egen dialog). Esc lukker via <dialog>.
  function windowKey(e: KeyboardEvent): void {
    if (isHelpKey(e, $route)) { e.preventDefault(); helpOpen = !helpOpen; }
  }
  const label: Record<NavRoute, "nav.home" | "nav.review" | "nav.search" | "nav.trash" | "nav.settings"> = {
    home: "nav.home", review: "nav.review", search: "nav.search", trash: "nav.trash", settings: "nav.settings",
  };
  // Tittelen følger selve skjermen: Personer og Regler er undersider under Innstillinger i menyen, men har egen tittel.
  const titleKey = (r: Route): "nav.people" | "nav.rules" | (typeof label)[NavRoute] =>
    r.name === "people" ? "nav.people" : r.name === "rules" ? "nav.rules" : label[navFor(r) ?? "home"];

  // Fokus til skjermtittel ved rutebytte (skjermleser annonserer ny skjerm); ikke ved første visning.
  let first = true;
  $effect(() => {
    void $route;
    if (first) { first = false; return; }
    void tick().then(() => main?.querySelector<HTMLElement>("h1")?.focus());
  });
  $effect(() => {
    void $route;
    void refreshCounts();
  });
  $effect(() => {
    document.title = `${$tr(titleKey($route))} · ${$tr("app.name")}`;
  });
</script>

<svelte:window onkeydown={windowKey} />

<a class="skip" href="#main" onclick={(e) => { e.preventDefault(); main?.focus(); }}>{$tr("a11y.skip.main")}</a>

<Help open={helpOpen} screen={helpScreenOf($route)} onClose={() => (helpOpen = false)} />

{#snippet demoNote()}
  <!-- Bare på nettsiden: den viser oppdiktede eksempeldata (MockBridge). -->
  {#if !isDesktopApp()}<p class="demo"><Icon name="info" /><span>{$tr("demo.note")}</span></p>{/if}
{/snippet}

<div class="app" class:bare={$route.name === "onboarding"}>
  {#if $route.name === "onboarding"}
    <!-- Onboarding i fullskjerm: ingen sidemeny, bare merket øverst (banner-landemerke). -->
    <header class="bare-head"><span class="brand"><span class="logo"><Logo size={24} /></span>{$tr("app.name")}</span>{@render demoNote()}</header>
  {:else}
  <Sidebar brand={$tr("app.name")} tag={isDesktopApp() ? undefined : $tr("demo.tag")} navLabel={$tr("nav.label")}>
    {#each NAV_ROUTES as n (n)}
      {@const c = countOf(n)}
      <NavItem href={navHash(n)} label={$tr(label[n])} current={navFor($route) === n} count={c.count} countLabel={c.label}>
        {#snippet icon()}<Icon name={iconOf[n]} filled={navFor($route) === n} />{/snippet}
      </NavItem>
    {/each}
    {#snippet footer()}
      {#if !isDesktopApp()}
        <!-- Bare på nettsiden: relativ lenke (Vercel sender videre til siste installasjonsfil). Ingen nettverkskall fra appen. -->
        <a class="install" href="/download"><span class="install-main">{$tr("install.button")}</span><span class="install-note">{$tr("install.note")}</span></a>
      {/if}
      {#if $route.name !== "cards"}
        <Button variant="quiet" ariaLabel={$tr("common.shortcuts")} ariaKeyshortcuts="F1" onclick={() => (helpOpen = true)}><span class="kb"><Icon name="keyboard" /><span class="kb-text">{$tr("common.shortcuts")}</span></span></Button>
      {/if}
      {#if version}<span class="ver">{$tr("update.version", { version })}</span>{/if}
    {/snippet}
  </Sidebar>
  {/if}

  <main id="main" tabindex="-1" bind:this={main}>
    {#if integrity !== "ok"}
      <RecoveryMode {integrity} onrecheck={() => void checkIntegrity()} />
    {:else if $route.name === "onboarding"}
      <Onboarding />
    {:else if $route.name === "home"}
      {@render demoNote()}
      <Home />
    {:else if $route.name === "review"}
      <Review kind={$route.kind} />
    {:else if $route.name === "group"}
      <Group id={$route.id} />
    {:else if $route.name === "series"}
      <SeriesCompare id={$route.id} />
    {:else if $route.name === "cards"}
      {#key $route.kind}
        <Cards kind={$route.kind} />
      {/key}
    {:else if $route.name === "search"}
      <Search />
    {:else if $route.name === "people"}
      <People />
    {:else if $route.name === "rules"}
      <Rules />
    {:else if $route.name === "trash"}
      <Trash />
    {:else}
      <Settings />
    {/if}
  </main>
</div>

<style>
  /* Appskall: ≥ 900 px sidemeny + arbeidsflate (rutenett med to kolonner), under 900 px toppmeny over arbeidsflaten. Se docs/design/LOFT.md. */
  .app { min-block-size: 100vh; background: var(--c-bg); display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  main { min-inline-size: 0; padding: var(--space-5) var(--gutter) var(--space-6); }
  main:focus { outline: none; }
  .kb { display: inline-flex; align-items: center; gap: var(--space-2); }
  .install {
    display: flex; flex-direction: column; gap: 0.125rem; justify-content: center; min-block-size: var(--target-min);
    padding: var(--space-2) var(--space-3); border-radius: var(--radius-sm); border: var(--border-width) solid var(--c-accent);
    background: var(--c-accent); color: var(--c-on-accent); text-decoration: none; text-align: center;
  }
  .install:hover { background: var(--c-accent-hover); border-color: var(--c-accent-hover); }
  .install-main { font-weight: var(--fw-semibold); font-size: var(--fs-md); }
  .install-note { font-size: var(--fs-xs); }
  /* Toppmeny: bare knappeteksten, notatet står i sidemenyen. */
  @media (max-width: 56.1875rem) { .install-note { display: none; } }
  /* Smalest: knappene i toppen er korte. Hurtigtastknappen viser bare ikonet og har navnet i aria-label. */
  @media (max-width: 39.9375rem) {
    .install { padding: var(--space-1) var(--space-3); }
    .install-main { font-size: var(--fs-sm); }
    .kb-text { display: none; }
  }
  @media (forced-colors: active) { .install { border: 3px solid ButtonText; background: ButtonFace; color: ButtonText; } }
  .ver { color: var(--c-text-muted); font-size: var(--fs-xs); font-variant-numeric: var(--num); padding-inline: var(--space-3); }
  .bare-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-5); padding: var(--space-3) var(--gutter); }
  .demo { display: flex; align-items: flex-start; gap: var(--space-2); margin: 0; color: var(--c-text-muted); font-size: var(--fs-sm); }
  .demo :global(.icon) { flex: none; margin-block-start: 0.125rem; }
  main > .demo { margin-block-end: var(--space-3); }
  .brand { font-family: var(--font-display); display: inline-flex; align-items: center; gap: var(--space-2); font-size: 1.0625rem; font-weight: 700; letter-spacing: var(--ls-tight); line-height: 1; }
  .logo { display: inline-flex; color: var(--c-accent); }
  @media (forced-colors: active) { .logo { color: CanvasText; } }
  .skip { border-radius: var(--radius-sm); box-shadow: var(--shadow-2); }
  @media (min-width: 56.25rem) {
    .app.bare { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); background: var(--c-bg); }
    .app.bare main { padding-block-start: 0; }
    .app { grid-template-columns: var(--nav-w) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
    /* Sidemenyen er sticky og 100 vh; kolonnen under den males i menyens farge så den når hele dokumenthøyden (ingen lys stripe nederst). */
    .app { background: linear-gradient(to right, var(--c-nav-bg) calc(var(--nav-w) - var(--border-width)), var(--c-border-subtle) calc(var(--nav-w) - var(--border-width)), var(--c-border-subtle) var(--nav-w), var(--c-bg) var(--nav-w)); }
    main { padding-block-start: var(--space-6); }
  }
  .skip { position: absolute; z-index: 20; inset-inline-start: var(--space-2); inset-block-start: -10rem; background: var(--c-surface); padding: var(--space-2) var(--space-3); }
  .skip:focus { inset-block-start: var(--space-2); }
</style>
