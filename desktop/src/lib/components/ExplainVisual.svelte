<!-- «Vis hvorfor»: visuell forklaring på miniatyr, frittstående (brukes fra CardExplain; kan brukes direkte i Gruppe og Kort).
     mode="sharpness": knappen «Vis skarphet» legger et halvgjennomsiktig rutenett over miniatyren som viser hvor bildet er skarpt
       (Laplace-varians per rute). Av som standard.
     mode="compare": «Sammenlign bildene» åpner blink (veksle mellom to bilder, knapp og Shift+B) og differanse (lyse områder = forskjell).
     Alt regnes lokalt i nettleseren på miniatyrer som allerede er lastet (data:-URL, ingenting forlater maskinen), og først når
     brukeren åpner visningen, aldri per kort. Visningen foreslår ingenting og endrer ingenting. Matte i lib/explainVisual.ts. -->
<script lang="ts">
  import type { CoreBridge } from "../../bridge/core-bridge";
  import { thumbsFor } from "../../bridge/thumbs";
  import type { Thumbnail } from "../../bridge/types";
  import { useBridge } from "../../context";
  import { fmt, tr } from "../i18n";
  import { diffPixels, gridFor, sharpnessGrid, type SharpGrid } from "../explainVisual";
  import Button from "./Button.svelte";

  interface Props {
    mode: "sharpness" | "compare";
    /** Bildet forklaringen gjelder (AssetId). */
    asset: number;
    /** Det andre bildet i sammenligningen (bare `mode="compare"`). */
    peer?: number;
    bridge?: CoreBridge;
    /** På den mørke scenen i Kortmodus: knappene bruker scenefargene. */
    onStage?: boolean;
  }
  let { mode, asset, peer, bridge, onStage = false }: Props = $props();
  // svelte-ignore state_referenced_locally
  const store = thumbsFor(useBridge(bridge));

  const uid = $props.id();
  let open = $state(false);
  let status: "idle" | "loading" | "ready" | "error" = $state("idle");
  let thumb: Thumbnail | null = $state(null);
  let other: Thumbnail | null = $state(null);
  let grid: SharpGrid | null = $state(null);
  let view: "blink" | "diff" = $state("blink");
  let shown: 1 | 2 = $state(1);
  let changed: number | null = $state(null);
  let overlay: HTMLCanvasElement | undefined = $state();
  let diffCanvas: HTMLCanvasElement | undefined = $state();
  let token = 0;

  const loadImage = (t: Thumbnail): Promise<HTMLImageElement> => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error("decode"));
    im.src = t.url;
  });
  function pixels(im: HTMLImageElement, w: number, h: number): ImageData {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(im, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  /** Henter miniatyrene (fra cachen hvis de er lastet) og regner ut. Kalles bare når visningen åpnes. */
  async function compute(): Promise<void> {
    const mine = ++token;
    status = "loading";
    try {
      const a = await store.load(asset).promise;
      const imA = await loadImage(a);
      if (mine !== token) return;
      thumb = a;
      if (mode === "sharpness") {
        const w = a.width, h = a.height;
        const { cols, rows } = gridFor(w, h);
        grid = sharpnessGrid(pixels(imA, w, h), cols, rows);
      } else {
        if (peer === undefined) throw new Error("peer");
        const b = await store.load(peer).promise;
        const imB = await loadImage(b);
        if (mine !== token) return;
        other = b;
        const d = diffPixels(pixels(imA, a.width, a.height), pixels(imB, a.width, a.height));
        changed = d.changed;
        diffRgba = d.rgba;
      }
      status = "ready";
    } catch {
      if (mine === token) status = "error";
    }
  }
  let diffRgba: Uint8ClampedArray | null = null;

  function toggle(): void {
    open = !open;
    if (open && status !== "ready") void compute();
  }

  // Tegner overlegget når lerretet og tallene finnes. Bare synlig tilstand leses; ingen animasjon.
  $effect(() => {
    if (!overlay || !grid || !thumb) return;
    const { cols, rows, level } = grid;
    const c = overlay;
    c.width = thumb.width; c.height = thumb.height;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const accent = getComputedStyle(c).getPropertyValue("--c-accent").trim() || "#0e5f6e";
    ctx.clearRect(0, 0, c.width, c.height);
    const cw = c.width / cols, ch = c.height / rows;
    ctx.fillStyle = accent; ctx.strokeStyle = accent; ctx.lineWidth = 2;
    for (let i = 0; i < level.length; i++) {
      if (level[i] <= 0) continue;
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      ctx.globalAlpha = 0.15 + 0.5 * level[i];
      ctx.fillRect(x, y, cw, ch);
      if (level[i] >= 0.35) { ctx.globalAlpha = 0.9; ctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2); }
    }
    ctx.globalAlpha = 1;
  });
  $effect(() => {
    if (!diffCanvas || !thumb || !diffRgba || view !== "diff") return;
    const c = diffCanvas;
    c.width = thumb.width; c.height = thumb.height;
    c.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(diffRgba), thumb.width, thumb.height), 0, 0);
  });

  function swap(): void { shown = shown === 1 ? 2 : 1; }
  function onkey(e: KeyboardEvent): void {
    if (mode === "compare" && view === "blink" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === "b") {
      e.preventDefault(); e.stopPropagation(); swap();
    }
  }
</script>

<div class="xv" data-mode={mode} data-open={open} onkeydown={onkey} role="presentation">
  <Button size="sm" {onStage} onclick={toggle}>
    {#if mode === "sharpness"}{open ? $tr("explainvis.sharp.hide") : $tr("explainvis.sharp.show")}{:else}{open ? $tr("explainvis.compare.hide") : $tr("explainvis.compare.show")}{/if}
  </Button>
  {#if open}
    <div class="panel" id={`${uid}-panel`}>
      {#if status === "loading"}
        <p class="muted" role="status">{$tr("common.loading")}</p>
      {:else if status === "error"}
        <p class="muted" role="status" data-xv="error">{$tr("explainvis.error")}</p>
      {:else if status === "ready" && thumb}
        {#if mode === "sharpness" && grid}
          <div class="stage" role="img" aria-label={$tr("explainvis.sharp.alt")} style:aspect-ratio={`${thumb.width} / ${thumb.height}`}>
            <img src={thumb.url} alt="" draggable="false" />
            <canvas bind:this={overlay} data-xv="overlay"></canvas>
          </div>
          <p class="note" data-xv="summary">
            {grid.sharpCount === 0 ? $tr("explainvis.sharp.flat") : $tr("explainvis.sharp.summary", { sharp: grid.sharpCount, total: grid.cols * grid.rows })}
          </p>
        {:else if mode === "compare" && other}
          <div class="seg" role="group" aria-label={$tr("explainvis.compare.mode")}>
            <Button size="sm" {onStage} variant={view === "blink" ? "primary" : "secondary"} onclick={() => (view = "blink")}>{$tr("explainvis.compare.blink")}</Button>
            <Button size="sm" {onStage} variant={view === "diff" ? "primary" : "secondary"} onclick={() => (view = "diff")}>{$tr("explainvis.compare.diff")}</Button>
          </div>
          {@const cur = shown === 1 ? thumb : other}
          <div class="stage" style:aspect-ratio={`${thumb.width} / ${thumb.height}`}>
            {#if view === "blink"}
              <img src={cur.url} alt={$tr("explainvis.compare.blink.alt", { n: shown })} draggable="false" data-shown={shown} />
            {:else}
              <div class="fill" role="img" aria-label={$tr("explainvis.compare.diff.alt")}><canvas bind:this={diffCanvas} data-xv="diff"></canvas></div>
            {/if}
          </div>
          {#if view === "blink"}
            <div class="row">
              <Button size="sm" {onStage} ariaKeyshortcuts="Shift+B" onclick={swap}>{$tr("explainvis.compare.swap")}</Button>
              <span class="muted" role="status" data-xv="shown">{$tr("explainvis.compare.showing", { n: shown })}</span>
            </div>
            <p class="note">{$tr("explainvis.compare.key")}</p>
          {:else if changed !== null}
            <p class="note" data-xv="summary">
              {changed < 0.005 ? $tr("explainvis.compare.same") : $tr("explainvis.compare.diff.summary", { pct: fmt.percent(changed) })}
            </p>
          {/if}
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .xv { margin-block-start: var(--space-2); min-inline-size: 0; }
  .panel { margin-block-start: var(--space-2); min-inline-size: 0; }
  .stage { position: relative; inline-size: 100%; max-inline-size: 16rem; max-block-size: 18rem; overflow: hidden; background: var(--c-well); border-radius: var(--radius-xs); }
  .fill { position: absolute; inset: 0; }
  .stage img, .stage canvas { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; object-fit: contain; display: block; }
  .stage::after { content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: var(--photo-outline); pointer-events: none; }
  .seg { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-block-end: var(--space-2); }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-block-start: var(--space-2); }
  p { margin: 0; overflow-wrap: anywhere; }
  .muted { color: var(--c-text-muted); font-size: var(--fs-sm); }
  .note { margin-block-start: var(--space-2); font-size: var(--fs-sm); }
  @media (forced-colors: active) { .stage { background: Canvas; } .stage::after { box-shadow: none; border: 1px solid CanvasText; } }
</style>
