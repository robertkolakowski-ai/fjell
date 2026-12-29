// Oversikt (dashboard) på Hjem mot MockBridge: tall, lenker, «Neste beste grep» (knapp, aldri automatisk), «Tømt» uten påstand om
// frigjort plass, tabell for tømt per måned, tomtilstand, axe 0 brudd (lys/mørk × bred/smal), pseudo uten avkutting.
// Skjermbilder (nb/en, lys/mørk) med SHOTS=1 (SHOTS_DIR, standard ../docs/screens/v1).
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { go, open, seedScan, type Lang } from "./helpers";

const axeSrc = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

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

/** Panelet monteres av Hjem i `.dash`; samme velger i alle språk (pseudo har forvrengt tekst). */
const panel = (page: Page) => page.locator(".dash");

async function scanned(page: Page, lang: Lang = "nb"): Promise<void> {
  if (lang === "pseudo") {
    // Strukturelle velgere som i tour.ts: pseudo-teksten kan ikke matches på navn.
    await open(page, "#/onboarding", lang);
    await page.locator(".onb > .row button").first().click();
    await page.locator(".onb > .row button").last().click();
    await page.locator("h1").filter({ hasText: /\d/ }).waitFor({ timeout: 15_000 });
  } else {
    await open(page, "#/", lang);
    await seedScan(page);
  }
  await go(page, "#/");
  await panel(page).locator("ul.tiles").first().waitFor();
}

/** Lagringskartet og listen over største mapper er foldet sammen; strukturell velger fordi pseudo har forvrengt tekst. */
async function openFolders(page: Page): Promise<void> {
  await panel(page).locator("details.where > summary").click();
  await expect(panel(page).getByTestId("storage-map")).toBeVisible();
}

/** Tøm papirkurven for godt (eneste vei der kjernen teller «Tømt» i mocken). */
async function emptyPermanently(page: Page): Promise<void> {
  await go(page, "#/trash");
  await page.getByRole("button", { name: "Tøm papirkurv …" }).click();
  const dlg = page.getByRole("dialog", { name: "Tøm papirkurven" });
  await dlg.getByRole("radio", { name: "Slett permanent" }).check();
  await dlg.getByRole("button", { name: "Fortsett" }).click();
  const perm = page.getByRole("dialog", { name: "Dette kan ikke angres" });
  await perm.getByRole("checkbox").check();
  await perm.getByRole("button", { name: /^Slett \d+ permanent/ }).click();
  await expect(page.locator(".done").getByText(/er permanent slettet/)).toBeVisible();
}

async function trashBlurry(page: Page): Promise<void> {
  await go(page, "#/review/blurry");
  await page.getByRole("button", { name: "Velg alle" }).click();
  await page.getByRole("button", { name: /^Flytt \d+/ }).click();
  await expect(page.getByText(/flyttet/).first()).toBeVisible();
}

test("tom oversikt før skann, så tall etter skann", async ({ page }) => {
  await open(page, "#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Før skann viser Hjem bare «Start skanning»: panelet er ikke montert, ingen feil.
  await expect(page.getByRole("alert")).toHaveCount(0);
  // Mappen er alt valgt: teksten ber om skanning, ikke om å velge mappe.
  await expect(page.getByText("Mappe: C:\\Bilder")).toBeVisible();
  await expect(page.getByText(/^Mappen er valgt\. Start skanningen/)).toBeVisible();
  await expect(page.getByText(/^Velg en mappe/)).toHaveCount(0);
  await scanned(page);
  const p = panel(page);
  for (const name of ["Brukt plass", "I papirkurven", "Tømt"]) await expect(p.getByText(name, { exact: true }).first()).toBeVisible();
  await expect(p.getByText(/Ingenting er tømt ennå/).first()).toBeVisible();
  // Hver forslagstype står ett sted på Hjem: kortet øverst med lenke til Gjennomgang, og ikke en gang til i oversikten.
  for (const [name, hash] of [
    ["Eksakte duplikater", "exact_dup"], ["Like bilder", "visual_dup"], ["Uskarpe", "blurry"], ["Skjermbilder", "screenshot"], ["Serier", "series"], ["Regelforslag", "rule"],
  ] as const) {
    await expect(page.locator(".cats").getByRole("link", { name: new RegExp(name) })).toHaveAttribute("href", new RegExp(`#/review/${hash}$`));
    if (hash !== "series") await expect(p.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveCount(0); // «Serier» har en egen teller under «Mer i Rydd»
  }
  await expect(p.getByRole("img", { name: /av \d+ forslag gjennomgått/ })).toBeVisible();
});

test("«Neste beste grep» er en knapp som åpner Gjennomgang, og skjer aldri av seg selv", async ({ page }) => {
  await scanned(page);
  const p = panel(page);
  await page.waitForTimeout(500);
  expect(new URL(page.url()).hash).toBe("#/");
  const btn = p.getByRole("button", { name: "Gå gjennom forslagene" });
  await expect(btn).toBeVisible();
  await btn.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/review\/[a-z_]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("papirkurv og «Tømt»: ingen påstand om frigjort plass, tabell per måned, lenke til papirkurven", async ({ page }) => {
  await scanned(page);
  await trashBlurry(page);
  await go(page, "#/");
  const p = panel(page);
  await p.getByRole("heading", { level: 3, name: "Neste steg" }).waitFor();
  await expect(p.getByRole("link", { name: /^I papirkurven/ })).toHaveAttribute("href", "#/trash");
  await expect(p.getByText(/Ingenting er tømt ennå/).first()).toBeVisible();
  await expect(p.getByRole("table")).toHaveCount(0);
  expect(await p.innerText()).not.toMatch(/frigjort(?!s)/i); // aldri påstand om frigjort diskplass

  // Etter tømming får «Tømt» tall og tabell; forklaringen sier at plassen først frigjøres når Windows Papirkurv tømmes.
  await emptyPermanently(page);
  await go(page, "#/");
  await p.getByRole("heading", { level: 3, name: "Neste steg" }).waitFor();
  const table = p.getByRole("table");
  await expect(table).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveText(["Måned", "Bilder", "Størrelse"]);
  await expect(table.getByRole("rowheader")).toHaveCount(1);
  await expect(p.getByText(/plassen frigjøres først når du tømmer den/)).toBeVisible();
});

test("lagringsstolpen: seks kategorier, seks ulike farger, og samme farge i forklaringen", async ({ page }) => {
  await scanned(page);
  const colors = (sel: string) => page.locator(sel).evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  const segs = await colors(".bar .seg:not(.trash, .keep)");
  expect(segs).toHaveLength(6);
  expect(new Set(segs).size).toBe(6);
  expect(await colors(".legend .sw:not(.trash, .keep)")).toEqual(segs);
});

test("små tellere og største mapper", async ({ page }) => {
  await scanned(page);
  const p = panel(page);
  await expect(p.getByRole("link", { name: /^Beskyttede/ })).toHaveAttribute("href", "#/settings");
  await expect(p.getByRole("link", { name: /^Personer/ })).toHaveAttribute("href", "#/people");
  await expect(p.getByRole("link", { name: /^Regler/ })).toHaveAttribute("href", "#/rules");
  // Foldet sammen til brukeren åpner med mus eller tastatur; overskriften er alltid synlig.
  await expect(p.getByRole("heading", { level: 3, name: "Største mapper" })).toBeVisible();
  await expect(p.getByTestId("storage-map")).toBeHidden();
  await expect(p.getByRole("listitem").filter({ hasText: /Familie/ })).toHaveCount(0);
  await p.locator("details.where > summary").focus();
  await page.keyboard.press("Enter");
  await expect(p.getByTestId("storage-map")).toBeVisible();
  await expect(p.getByRole("listitem").filter({ hasText: /Familie/ })).toHaveCount(1);
});

test("lagringskart: SVG med navn, alle mapper som ruter, og listen har samme tall", async ({ page }) => {
  await scanned(page);
  const p = panel(page);
  await openFolders(page);
  const map = p.getByTestId("storage-map").getByRole("img", { name: /Lagringskart over de 3 største mappene/ });
  await expect(map).toBeVisible();
  await expect(p.locator("[data-testid=storage-map] g[data-folder]")).toHaveCount(3);
  // Det tilgjengelige alternativet: listen har størrelse og «kan ryddes» per mappe.
  const fam = p.getByRole("listitem").filter({ hasText: /Familie/ });
  await expect(fam).toContainText("64 bilder kan ryddes");
  await expect(p.locator("[data-testid=storage-map] g[data-folder=Familie] title")).toHaveText(/Familie: .* hvorav .* kan ryddes/);
  await axe(page, "lagringskart");
});

const VIEWPORTS = { bred: { width: 1280, height: 900 }, smal: { width: 360, height: 740 } } as const;
for (const scheme of ["light", "dark"] as const) {
  for (const [vp, size] of Object.entries(VIEWPORTS)) {
    test(`axe oversikt ${scheme} ${vp}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await scanned(page);
      await axe(page, "oversikt med forslag");
      await openFolders(page);
      await axe(page, "oversikt med mapper åpnet");
      await trashBlurry(page);
      await emptyPermanently(page);
      await go(page, "#/");
      await expect(panel(page).getByRole("table")).toBeVisible();
      await axe(page, "oversikt med tømt-tabell");
    });
  }
}

for (const lang of ["pseudo", "en"] as const) {
  for (const [vp, size] of Object.entries(VIEWPORTS)) {
    test(`ingen avkutting i ${lang} (${vp})`, async ({ page }) => {
      await page.setViewportSize(size);
      await scanned(page, lang);
      await openFolders(page);
      const out = await page.evaluate(() => {
        const out: string[] = [];
        const de = document.documentElement;
        if (de.scrollWidth > de.clientWidth + 1) out.push(`horisontal rulling ${de.scrollWidth} > ${de.clientWidth}`);
        for (const el of document.querySelectorAll<HTMLElement>(".dash *")) {
          const cs = getComputedStyle(el);
          if ((cs.overflowX === "hidden" || cs.textOverflow === "ellipsis") && el.scrollWidth > el.clientWidth + 1) out.push(`avkuttet: ${el.tagName}.${el.className}`);
          if (el.matches("a, button") && el.scrollWidth > el.clientWidth + 1) out.push(`renner over: ${el.textContent}`);
        }
        return out;
      });
      expect(out).toEqual([]);
    });
  }
}

test("skjermbilder av oversikten", async ({ page }) => {
  test.skip(!process.env.SHOTS, "bare med SHOTS=1");
  test.setTimeout(180_000);
  const dir = process.env.SHOTS_DIR ?? "../docs/screens/v1";
  await page.setViewportSize({ width: 1100, height: 900 });
  for (const lang of ["nb", "en"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await scanned(page, lang);
      await panel(page).scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await panel(page).screenshot({ path: `${dir}/oversikt-${lang}-${scheme}.jpg`, type: "jpeg", quality: 60 });
    }
  }
});
