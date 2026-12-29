// Lokalt søk (docs/v1/SOK.md) mot MockBridge: søk på filnavn/mappe, typevalg, kamera, nullstill, «Vis flere», ingen nettverkskall,
// axe (lys/mørk × bred/smal, 0 brudd) og pseudo-språk uten avkutting.
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { go, open } from "./helpers";

const axeSrc = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const VIEWPORTS = { bred: { width: 1280, height: 800 }, smal: { width: 360, height: 740 } } as const;

async function axe(page: Page, where: string): Promise<void> {
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: axeSrc });
  await page.waitForTimeout(150);
  const res = await page.evaluate(async (tags) => {
    // @ts-expect-error axe injiseres
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: tags } });
    return r.violations.map((v: { id: string; nodes: { target: unknown[] }[] }) => ({ id: v.id, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
  }, TAGS);
  expect(res, `axe-brudd: ${where}`).toEqual([]);
}

test("søk på filnavn, mappe, type og kamera, og nullstill", async ({ page }) => {
  await open(page, "#/search");
  await expect(page.getByRole("heading", { level: 1, name: "Søk i bildene" })).toBeVisible();
  const list = page.getByRole("list", { name: "Treff" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  const all = await list.getByRole("listitem").count();

  await page.getByLabel("Filnavn, mappe eller dato").fill("ferie");
  await expect(list.getByRole("listitem")).not.toHaveCount(all);
  const ferie = await list.getByRole("listitem").count();
  expect(ferie).toBeGreaterThan(0);
  expect(ferie).toBeLessThan(all);

  await page.getByLabel("Filnavn, mappe eller dato").fill("");
  await page.getByLabel("Type", { exact: true }).selectOption("screenshot");
  await expect(list.getByRole("listitem")).not.toHaveCount(ferie);
  const shots = await list.getByRole("listitem").count();
  expect(shots).toBeLessThan(all);
  await page.getByLabel("Kamera", { exact: true }).selectOption("yes");
  await expect(page.getByText("Ingen treff").first()).toBeVisible();

  await page.getByRole("button", { name: "Nullstill" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(all);
  await expect(page.getByRole("button", { name: "Nullstill" })).toBeDisabled();
});

test("sorter treffene: eldste og største først, valget overlever «Nullstill» og Forrige/Neste følger rekkefølgen", async ({ page }) => {
  await open(page, "#/search");
  const names = page.getByRole("list", { name: "Treff" }).locator(".name");
  const metas = page.getByRole("list", { name: "Treff" }).locator(".meta");
  await expect(names.first()).toBeVisible();
  const newest = await names.allTextContents();
  const sort = page.getByLabel("Sorter");
  await expect(sort).toHaveValue("newest");

  await sort.focus();
  await sort.selectOption("oldest");
  await expect(names.first()).not.toHaveText(newest[0]);
  await expect(names).toHaveText([...newest].reverse());
  await expect(sort).toBeFocused(); // fokus blir på valget når treffene byttes ut

  await sort.selectOption("largest");
  await expect(names.first()).not.toHaveText(newest[newest.length - 1]);
  const unit = { kB: 1, MB: 1000, GB: 1e6 } as const;
  const size = (t: string): number => {
    const m = /([\d,]+)\s(kB|MB|GB)$/.exec(t)!;
    return Number(m[1].replace(",", ".")) * unit[m[2] as keyof typeof unit];
  };
  const sizes = (await metas.allTextContents()).map(size);
  expect(sizes).toEqual([...sizes].sort((a, b) => b - a));

  await page.getByLabel("Filnavn, mappe eller dato").fill("ferie");
  await expect(names).not.toHaveCount(newest.length);
  await page.getByRole("button", { name: "Nullstill" }).click();
  await expect(names).toHaveCount(newest.length);
  await expect(sort).toHaveValue("largest");

  const [first, second] = await names.allTextContents();
  await page.getByRole("button", { name: `Vis ${first} stort` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(first);
  await dialog.getByRole("button", { name: "Neste" }).click();
  await expect(dialog).toContainText(second);
});

test("åpne et treff stort, bla og lukk: fokus følger bildet", async ({ page }) => {
  await open(page, "#/search");
  const tiles = page.getByRole("list", { name: "Treff" }).getByRole("button");
  await expect(tiles.first()).toBeVisible();
  const total = await tiles.count();
  await tiles.first().focus();
  await page.keyboard.press("Enter");
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible();
  const first = await dlg.getByRole("heading").textContent();
  await expect(dlg.getByRole("img", { name: first! })).toBeVisible();
  await expect(dlg.getByText(`1 av ${total}`, { exact: true })).toBeVisible();
  await expect(dlg.getByText(/^Mappe: /)).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Forrige" })).toHaveAttribute("aria-disabled", "true");
  await dlg.getByRole("button", { name: "Neste" }).click();
  await expect(dlg.getByRole("heading")).not.toHaveText(first!);
  await expect(dlg.getByText(`2 av ${total}`, { exact: true })).toBeVisible();
  await expect(dlg.getByRole("button", { name: /slett|papirkurv/i })).toHaveCount(0); // bare visning
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(tiles.nth(1)).toBeFocused();
});

for (const [scheme, width, lang] of [["light", 1280, "nb"], ["dark", 1280, "nb"], ["light", 360, "nb"], ["dark", 360, "nb"], ["light", 360, "pseudo"]] as const) {
  test(`stor visning: axe og ingen avkutting ${scheme} ${width} ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await open(page, "#/search", lang);
    await page.locator("main .grid button").first().click();
    await expect(page.locator("dialog[open] img")).toBeVisible();
    await axe(page, "stor visning");
    expect(await page.locator("dialog[open]").evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1);
    await expect(page.locator("dialog[open] .actions button").last()).toBeInViewport({ ratio: 1 });
  });
}

test("fra treff til Gjennomgang: gruppe for duplikater, kategori for uskarpe", async ({ page }) => {
  await open(page, "#/search");
  for (const [kind, url] of [["duplicate", /#\/group\/\d+$/], ["blurry", /#\/review\/blurry$/], ["series", /#\/series\/\d+$/]] as const) {
    await go(page, "#/search");
    await page.getByLabel("Type", { exact: true }).selectOption(kind);
    await expect(page.locator(".hit .kinds").first()).toBeVisible();
    await page.waitForTimeout(250); // søket er forsinket og kan bytte listen
    await page.getByRole("list", { name: "Treff" }).getByRole("button").first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Se i Gjennomgang" }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  }
});

test("ingen sletteknapper på Søk og ingen ny hurtigtast", async ({ page }) => {
  await open(page, "#/search");
  await expect(page.getByRole("list", { name: "Treff" })).toBeVisible();
  await expect(page.getByRole("button", { name: /slett|papirkurv|trash/i })).toHaveCount(0);
  await expect(page.locator("[aria-keyshortcuts]").filter({ hasNot: page.getByText("Hurtigtaster") })).toHaveCount(0);
});

test("søket kaller ikke nettverket", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith("http://localhost") && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) calls.push(r.url()); });
  await open(page, "#/search");
  await page.getByLabel("Filnavn, mappe eller dato").fill("2026");
  await page.waitForTimeout(400);
  expect(calls).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  for (const [vp, size] of Object.entries(VIEWPORTS)) {
    test(`axe: søk ${scheme} ${vp}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await open(page, "#/search");
      await expect(page.getByRole("list", { name: "Treff" }).getByRole("listitem").first()).toBeVisible();
      await axe(page, "søk med treff");
      await page.getByLabel("Filnavn, mappe eller dato").fill("finnesikke");
      await expect(page.getByText("Ingen treff").first()).toBeVisible();
      await axe(page, "søk uten treff");
    });
  }
}

for (const lang of ["pseudo", "en"] as const) {
  for (const [vp, size] of Object.entries(VIEWPORTS)) {
    test(`${lang}: søk uten sideskroll ${vp}`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, "#/search", lang);
      await expect(page.locator("main li").first()).toBeVisible();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(1);
    });
  }
}
