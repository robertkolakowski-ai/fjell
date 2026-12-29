// Rydd fase B: kategorifaner i Gjennomgang og «én gruppe om gangen» med Beholdes/Flyttes-merker. MockBridge uten ventetid.
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { go, open, seedScan } from "./helpers";

const axeSrc = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

test("kategorifaner: navigasjon med antall og aktiv kategori", async ({ page }) => {
  await open(page, "#/review/exact_dup");
  const nav = page.getByRole("navigation", { name: "Kategorier" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: /Eksakte duplikater/ })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: /Like bilder/ })).not.toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: /Uskarpe/ }).click();
  await expect(page).toHaveURL(/#\/review\/blurry$/);
  await expect(page.getByRole("navigation", { name: "Kategorier" }).getByRole("link", { name: /Uskarpe/ })).toHaveAttribute("aria-current", "page");
});

for (const [width, rows] of [[320, 2], [390, 2], [1280, 1]] as const) {
  test(`kategorifaner: ${rows} rad(er) i ${width} px, og alle valgene er synlige`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, "#/");
    await seedScan(page);
    await go(page, "#/review/rule");
    const links = page.getByRole("navigation", { name: "Kategorier" }).getByRole("link");
    await expect(links).toHaveCount(6);
    const tops = await links.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(rows);
    for (const l of await links.all()) await expect(l).toBeInViewport({ ratio: 1 });
  });
}

test("kategorifaner viser antall etter skanning", async ({ page }) => {
  await open(page, "#/");
  await seedScan(page);
  await go(page, "#/review/exact_dup");
  const tab = page.getByRole("navigation", { name: "Kategorier" }).getByRole("link", { name: /Eksakte duplikater/ });
  await expect(tab).toContainText(/\d+$/);
  await expect(tab).not.toContainText(/ 0$/);
});

for (const width of [320, 390, 1280]) {
  test(`gruppe: merkene ligger utenfor bildene i ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, "#/group/1");
    await expect(page.locator(".items .item")).toHaveCount(3); // bildene lastes først når de er i syne
    const hits = await page.locator(".items .item").evaluateAll((els) => els.flatMap((li) => {
      const img = li.querySelector(".img")!.getBoundingClientRect();
      return [...li.querySelectorAll(".num, .flag, .mark")].filter((m) => {
        const r = m.getBoundingClientRect();
        return r.width === 0 || (r.top < img.bottom && r.bottom > img.top && r.left < img.right && r.right > img.left);
      }).map((m) => m.className);
    }));
    expect(hits).toEqual([]);
  });
}

test("gruppe: bildene kommer før gruppelisten i smale vinduer, både på skjermen og i DOM-en", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "#/group/1");
  const order = () => page.evaluate(() => {
    const scene = document.querySelector(".scene")!, rail = document.querySelector(".rail")!;
    const s = scene.getBoundingClientRect(), r = rail.getBoundingClientRect();
    return { dom: !!(scene.compareDocumentPosition(rail) & Node.DOCUMENT_POSITION_FOLLOWING), under: r.top >= s.bottom, left: r.right <= s.left };
  });
  await expect(page.locator(".rail")).toHaveCount(1);
  expect(await order()).toEqual({ dom: true, under: true, left: false });
  await expect(page.getByRole("img", { name: "Bilde 1 av 3" })).toBeInViewport({ ratio: 1 });
  // Bredt vindu: listen til venstre og først i DOM-en. Den finnes bare ett sted om gangen.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(order).toEqual({ dom: false, under: false, left: true });
  await expect(page.locator(".rail")).toHaveCount(1);
});

test("gruppe: fremdrift, merker og veksling mellom Beholdes og Flyttes", async ({ page }) => {
  await open(page, "#/group/1");
  await expect(page.getByText(/^Gruppe 1 av \d+$/).first()).toBeVisible();
  await expect(page.locator("progress")).toHaveCount(1);
  await expect(page.getByText("Beholdes", { exact: true })).toHaveCount(1); // bare beste er forhåndsvalgt
  await expect(page.getByText("Flyttes til papirkurv", { exact: true })).toHaveCount(2);
  await expect(page.getByText(/^2 bilder · .* flyttes til papirkurven$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Behold dette, flytt 2 til papirkurv" })).toBeVisible();

  await page.getByRole("button", { name: "Behold dette" }).first().click();
  await expect(page.getByText("Beholdes", { exact: true })).toHaveCount(2);
  await expect(page.getByText(/^1 bilde · .* flyttes til papirkurven$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Behold dette, flytt 1 til papirkurv" })).toBeVisible();

  await page.getByRole("button", { name: "Bruk anbefaling" }).click();
  await expect(page.getByText("Flyttes til papirkurv", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Bruk anbefaling" })).toHaveCount(0);
});

test("gruppe: «Hopp over» går til neste gruppe uten å bestemme noe", async ({ page }) => {
  await open(page, "#/group/1");
  await page.getByRole("button", { name: "Hopp over" }).click();
  await expect(page).not.toHaveURL(/#\/group\/1$/);
  await page.goBack();
  await expect(page.getByRole("button", { name: "Behold dette, flytt 2 til papirkurv" })).toBeVisible(); // gruppen er urørt
});

test("gruppe: merket «behold» flyttes ikke og angre tar tilbake flyttingen", async ({ page }) => {
  await open(page, "#/group/1");
  await page.getByRole("button", { name: "Behold dette" }).first().click();
  await page.getByRole("button", { name: "Behold dette, flytt 1 til papirkurv" }).click();
  await expect(page.getByText("Gruppen er ferdig. 1 bilde i papirkurven.")).toBeVisible();
  await page.getByRole("button", { name: "Angre" }).click();
  await expect(page.getByRole("button", { name: /^Behold dette, flytt \d+ til papirkurv/ })).toBeVisible();
});

test("gruppe: ingen a11y-brudd med merker og fremdrift", async ({ page }) => {
  await open(page, "#/group/1");
  await page.getByRole("button", { name: "Behold dette" }).first().click();
  await page.addScriptTag({ path: axeSrc });
  const res = await page.evaluate(async () => {
    // @ts-expect-error axe injiseres
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] } });
    return r.violations.map((v: { id: string; nodes: { target: unknown[] }[] }) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`);
  });
  expect(res).toEqual([]);
});

test("gruppe og faner: pseudo-lokale gir ingen sidelengs rulling", async ({ page }) => {
  for (const hash of ["#/review/exact_dup", "#/group/1"]) {
    await open(page, hash, "pseudo");
    const over = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(over, hash).toBe(false);
    await go(page, "#/");
  }
});
