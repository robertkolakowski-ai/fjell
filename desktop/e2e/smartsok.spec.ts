// Valgfri skyanalyse i Innstillinger (docs/v1/SMARTSOK.md) mot MockBridge med falsk leverandør: av som standard, nøkkelfelt,
// samtykkedialog som sier hva som sendes, beskrivelser gjør at Søk finner bilder, sletting, ingen nettkall og axe (lys/mørk).
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { go, open } from "./helpers";

const axeSrc = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const KEY = "sk-ant-api03-TESTNOKKEL-abcdefghijklmnop";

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

const card = (page: Page) => page.getByRole("group", { name: "Søk med vanlig språk (valgfritt)" });

test("av som standard; nøkkel, samtykke, beskrivelser og søk med vanlig språk", async ({ page }) => {
  await open(page, "#/settings");
  const c = card(page);
  await expect(c).toBeVisible();
  // Uten nøkkel: feltet vises, av/på er låst, og ingenting er på.
  await expect(c.getByLabel("API-nøkkel fra Anthropic")).toBeVisible();
  await expect(c.getByRole("radio", { name: "På" })).toBeDisabled();
  await expect(c.getByText("Uten nøkkel og uten ditt samtykke er funksjonen av.")).toBeVisible();

  // Ugyldig nøkkel avvises med forklaring; feltet tømmes.
  await c.getByLabel("API-nøkkel fra Anthropic").fill("kort");
  await c.getByRole("button", { name: "Lagre nøkkel" }).click();
  await expect(c.getByRole("alert")).toContainText("Nøkkelen ser ikke riktig ut");
  await expect(c.getByLabel("API-nøkkel fra Anthropic")).toHaveValue("");

  // Gyldig nøkkel: feltet er borte og nøkkelen vises ikke noe sted.
  await c.getByLabel("API-nøkkel fra Anthropic").fill(KEY);
  await c.getByRole("button", { name: "Lagre nøkkel" }).click();
  await expect(c.getByText("En nøkkel er lagret. Den vises ikke.")).toBeVisible();
  await expect(page.getByText("TESTNOKKEL")).toHaveCount(0);
  await expect(c.locator("input[type=password]")).toHaveCount(0);

  // «På» åpner samtykket, men slår ikke på før bekreftelse. Avbryt lar den stå av.
  await c.getByRole("radio", { name: "På" }).check({ force: true });
  const dlg = page.getByRole("dialog", { name: "Slå på skyanalyse?" });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText("høyst 256 piksler");
  await expect(dlg).toContainText("Filnavn, mappenavn, stier, tidspunkt og EXIF-data");
  await dlg.getByRole("button", { name: "Avbryt" }).click();
  await expect(dlg).toBeHidden();
  await expect(c.getByRole("radio", { name: "Av" })).toBeChecked();

  // Bekreft: slås på og jobben går til alle bilder er beskrevet.
  await c.getByRole("radio", { name: "På" }).check({ force: true });
  await page.getByRole("dialog", { name: "Slå på skyanalyse?" }).getByRole("button", { name: "Slå på og send miniatyrer" }).click();
  await expect(c.getByText(/^(\d+) av \1 bilder har fått beskrivelse$/)).toBeVisible({ timeout: 10_000 });

  // Søk finner bilder på innholdet (ikke filnavnet).
  await go(page, "#/search");
  await page.getByLabel("Filnavn, mappe eller dato").fill("strand");
  await expect(page.getByRole("list", { name: "Treff" }).getByRole("listitem").first()).toBeVisible();

  // Slett beskrivelsene: bekreftelse, så er søket tomt igjen.
  await go(page, "#/settings");
  await card(page).getByRole("button", { name: "Slett beskrivelsene" }).click();
  const del = page.getByRole("dialog", { name: "Slette alle beskrivelser?" });
  await expect(del).toBeVisible();
  await del.getByRole("button", { name: "Slett beskrivelsene" }).click();
  await expect(card(page).getByText(/beskrivelser slettet/)).toBeVisible();
  await go(page, "#/search");
  await page.getByLabel("Filnavn, mappe eller dato").fill("strand");
  await expect(page.getByText("Ingen treff").first()).toBeVisible();
});

// Regresjon: «lukk»-hendelsen fra en programmatisk lukket dialog kommer som egen oppgave. Kom den etter at «På» var valgt på nytt,
// avbrøt den det nye samtykket og tilbakestilte radioknappen (flaky i CI).
test("samtykke åpnet på nytt rett etter avbryt blir stående åpent", async ({ page }) => {
  await open(page, "#/settings");
  const c = card(page);
  await c.getByLabel("API-nøkkel fra Anthropic").fill(KEY);
  await c.getByRole("button", { name: "Lagre nøkkel" }).click();
  await expect(c.getByText("En nøkkel er lagret. Den vises ikke.")).toBeVisible();
  await c.getByRole("radio", { name: "På" }).check({ force: true });
  await expect(page.getByRole("dialog", { name: "Slå på skyanalyse?" })).toBeVisible();
  await page.evaluate(async () => {
    const tick = () => new Promise<void>((r) => queueMicrotask(r));
    const dlg = document.querySelector<HTMLDialogElement>("dialog[aria-labelledby=sc-t]")!;
    [...dlg.querySelectorAll("button")].find((x) => (x.textContent ?? "").includes("Avbryt"))!.click();
    for (let i = 0; i < 20; i++) await tick(); // la effektene kjøre, men ikke «lukk»-oppgaven
    [...document.querySelectorAll<HTMLInputElement>('input[name="smart-enabled"]')].find((i) => i.value === "on")!.click();
    await new Promise((r) => setTimeout(r, 100));
  });
  await expect(page.getByRole("dialog", { name: "Slå på skyanalyse?" })).toBeVisible();
  await expect(c.getByRole("radio", { name: "På" })).toBeChecked();
});

test("feil fra tjenesten vises som forklaring, ikke som rå tekst", async ({ page }) => {
  await open(page, "#/settings");
  const c = card(page);
  await c.getByLabel("API-nøkkel fra Anthropic").fill("sk-ant-api03-UGYLDIG-abcdefghijklmnopqrst");
  await c.getByRole("button", { name: "Lagre nøkkel" }).click();
  await c.getByRole("radio", { name: "På" }).check({ force: true });
  await page.getByRole("dialog").getByRole("button", { name: "Slå på og send miniatyrer" }).click();
  await expect(c.getByRole("alert")).toContainText("Tjenesten avviste nøkkelen", { timeout: 10_000 });
});

test("skyanalysen i mocken gjør ingen nettkall", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith("http://localhost") && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) calls.push(r.url()); });
  await open(page, "#/settings");
  const c = card(page);
  await c.getByLabel("API-nøkkel fra Anthropic").fill(KEY);
  await c.getByRole("button", { name: "Lagre nøkkel" }).click();
  await c.getByRole("radio", { name: "På" }).check({ force: true });
  await page.getByRole("dialog").getByRole("button", { name: "Slå på og send miniatyrer" }).click();
  await expect(c.getByText(/^(\d+) av \1 bilder har fått beskrivelse$/)).toBeVisible({ timeout: 10_000 });
  expect(calls).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe: innstillinger med skyanalyse og samtykkedialog ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, "#/settings");
    await axe(page, `innstillinger ${scheme}`);
    const c = card(page);
    await c.getByLabel("API-nøkkel fra Anthropic").fill(KEY);
    await c.getByRole("button", { name: "Lagre nøkkel" }).click();
    await c.getByRole("radio", { name: "På" }).check({ force: true });
    await expect(page.getByRole("dialog", { name: "Slå på skyanalyse?" })).toBeVisible();
    await axe(page, `samtykke ${scheme}`);
  });
}

for (const lang of ["pseudo", "en"] as const) {
  test(`${lang}: kortet har ingen sideskroll`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await open(page, "#/settings", lang);
    await page.waitForTimeout(150);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(over).toBe(false);
  });
}
