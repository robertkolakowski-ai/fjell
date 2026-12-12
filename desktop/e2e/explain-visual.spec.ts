// «Vis hvorfor» (ExplainVisual) i komponentgalleriet mot MockBridge: skarphetsoverlegg (av som standard, «Vis skarphet»),
// blink-sammenligning (knapp og Shift+B) og differanse. Alt regnes lokalt på miniatyrer; axe 0 brudd; ingen nettverkskall utenfor appen.
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { go, open, seedScan } from "./helpers";

const axeSrc = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
async function axe(page: Page, where: string, sel = '[data-testid="gallery-explain"]'): Promise<void> {
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: axeSrc });
  const res = await page.evaluate(async (sel) => {
    // @ts-expect-error axe injiseres
    const r = await window.axe.run(document.querySelector(sel), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] } });
    return r.violations.map((v: { id: string }) => v.id);
  }, sel);
  expect(res, `axe-brudd: ${where}`).toEqual([]);
}

async function gallery(page: Page, scheme: "light" | "dark" = "light") {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await page.goto("/?gallery");
  const g = page.getByTestId("gallery-explain");
  await expect(g).toBeVisible();
  return g;
}

for (const scheme of ["light", "dark"] as const) {
  test(`skarphet: av som standard, «Vis skarphet» tegner rutenett (${scheme})`, async ({ page }) => {
    const g = await gallery(page, scheme);
    const btn = g.getByRole("button", { name: "Vis skarphet" });
    await expect(btn).toBeVisible();
    await expect(g.locator("[data-xv=overlay]")).toHaveCount(0);
    const t0 = Date.now();
    await btn.click();
    await expect(g.locator("[data-xv=overlay]")).toBeVisible();
    await expect(g.getByRole("img", { name: /rutenett som viser hvor i bildet det er skarpt/ })).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(1000);
    const painted = await g.locator("[data-xv=overlay]").evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
      return false;
    });
    expect(painted).toBe(true);
    await expect(g.locator("[data-xv=summary]").first()).toContainText(/av \d+ ruter er skarpe|ingen ruter skiller seg/);
    await axe(page, "skarphet åpen");
    await g.getByRole("button", { name: "Skjul skarphet" }).click();
    await expect(g.locator("[data-xv=overlay]")).toHaveCount(0);
  });

  test(`blink og differanse (${scheme})`, async ({ page }) => {
    const g = await gallery(page, scheme);
    await g.getByRole("button", { name: "Sammenlign bildene" }).click();
    await expect(g.getByRole("img", { name: "Bilde 1 av 2" })).toBeVisible();
    await expect(g.locator("[data-xv=shown]")).toHaveText("Viser bilde 1 av 2");
    await g.getByRole("button", { name: "Bytt bilde" }).click();
    await expect(g.getByRole("img", { name: "Bilde 2 av 2" })).toBeVisible();
    // Tast: Shift+B bytter tilbake når fokus er i visningen (ingen enkelttegn-taster uten modifikator).
    await g.getByRole("button", { name: "Bytt bilde" }).focus();
    await page.keyboard.press("Shift+B");
    await expect(g.getByRole("img", { name: "Bilde 1 av 2" })).toBeVisible();
    await page.keyboard.press("b");
    await expect(g.getByRole("img", { name: "Bilde 1 av 2" })).toBeVisible();
    await g.getByRole("button", { name: "Differanse" }).click();
    await expect(g.locator("[data-xv=diff]")).toBeVisible();
    await expect(g.locator("[data-xv=summary]").last()).toContainText(/skiller seg tydelig|Ingen tydelig forskjell/);
    await axe(page, "differanse");
  });
}

// «Vis hvorfor» koblet inn i skjermene: Kortmodus (uskarpe og nesten like) og Gruppe-panelet får bildet (og keeper som
// sammenligningsbilde) fra kortet. Visningen er lukket til brukeren åpner den.
for (const scheme of ["light", "dark"] as const) test(`Kortmodus: uskarpt kort har «Vis skarphet» på scenen (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await open(page);
  await seedScan(page);
  await go(page, "#/cards/blurry");
  const btn = page.getByRole("button", { name: "Vis skarphet" });
  await expect(btn).toBeVisible();
  await expect(page.locator("[data-xv=overlay]")).toHaveCount(0);
  await axe(page, `kort lukket ${scheme}`, ".explainwrap");
  await btn.click();
  await expect(page.locator("[data-xv=overlay]")).toBeVisible();
  await axe(page, `kort åpen ${scheme}`, ".explainwrap");
});

test("Kortmodus: nesten like har «Sammenlign bildene» mot keeper", async ({ page }) => {
  await open(page);
  await seedScan(page);
  await go(page, "#/cards/visual_dup");
  await page.getByRole("button", { name: "Sammenlign bildene" }).click();
  await expect(page.getByRole("img", { name: "Bilde 1 av 2" })).toBeVisible();
});

test("Gruppe: panelet har «Sammenlign bildene» for nesten like", async ({ page }) => {
  await open(page);
  await seedScan(page);
  await go(page, "#/review/visual_dup");
  await page.locator("a.open").first().click();
  await expect(page).toHaveURL(/#\/group\//);
  const btn = page.getByRole("button", { name: "Sammenlign bildene" });
  await expect(btn.first()).toBeVisible();
});
