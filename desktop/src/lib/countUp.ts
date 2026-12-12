// Opptelling av tall ved første visning (V2 2.5). Bare pynt: sluttverdien står i DOM-en med en gang (for skjermleser og e2e);
// animasjonen er en tekstendring i en aria-hidden-kopi. Hopper over med prefers-reduced-motion og når verdien er vist før.
const seen = new Set<string>();

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Verdien ved tidspunkt t (0..1) med ease-out; heltall, slutter nøyaktig på `to`. */
export function countAt(from: number, to: number, t: number): number {
  if (t >= 1) return to;
  if (t <= 0) return from;
  const e = 1 - (1 - t) ** 3;
  return Math.round(from + (to - from) * e);
}

/** Skal denne nøkkelen animeres? Sant bare første gang (og ikke ved redusert bevegelse); registrerer nøkkelen. */
export function shouldAnimate(key: string): boolean {
  if (prefersReducedMotion() || seen.has(key)) { seen.add(key); return false; }
  seen.add(key);
  return true;
}

/** Svelte-action: teller opp node.textContent fra 0 til `value` på `ms` ms. `format` gir teksten for et tall. */
export function countUp(node: HTMLElement, opts: { value: number; key: string; format?: (n: number) => string; ms?: number }): { destroy(): void } {
  const fmt = opts.format ?? String;
  node.textContent = fmt(opts.value);
  let raf = 0;
  if (shouldAnimate(opts.key)) {
    const ms = opts.ms ?? 480;
    const t0 = performance.now();
    const tick = (now: number): void => {
      const t = (now - t0) / ms;
      node.textContent = fmt(countAt(0, opts.value, t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  return { destroy: () => cancelAnimationFrame(raf) };
}
