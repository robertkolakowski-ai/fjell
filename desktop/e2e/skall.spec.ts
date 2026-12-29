// V2-skall og felles komponenter: lokal skrift, merke, sidemeny, bevegelse, tomme tilstander/skjelett i galleriet (axe, høykontrast, pseudo).
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { go, open, seedScan } from "./helpers";

const axeSrc = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

async function axe(page: Page, where: string, ctx = "html"): Promise<void> {
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: axeSrc });
  const res = await page.evaluate(async ({ tags, ctx }) => {
    // @ts-expect-error axe injiseres
    const r = await window.axe.run(document.querySelector(ctx) ?? document, { runOnly: { type: "tag", values: tags } });
    return r.violations.map((v: { id: string; nodes: { target: unknown[] }[] }) => ({ id: v.id, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
  }, { tags: TAGS, ctx });
  expect(res, `axe-brudd: ${where}`).toEqual([]);
}

test("skrift: Inter Variable lastes fra egen opprinnelse (ingen eksterne forespørsler)", async ({ page }) => {
  const external: string[] = [];
  const fonts: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "localhost") external.push(r.url());
    if (/\.woff2?$/.test(u.pathname)) fonts.push(u.pathname);
  });
  await open(page, "#/", "nb");
  await page.evaluate(() => document.fonts.load('600 16px "Inter Variable"', "Fjellæøå"));
  expect(await page.evaluate(() => document.fonts.check('600 16px "Inter Variable"', "Fjellæøå"))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?Inter Variable/);
  // Overskrifter og ordmerke bruker Schibsted Grotesk, også lokalt bundlet.
  await page.evaluate(() => document.fonts.load('700 24px "Schibsted Grotesk Variable"', "Ryddæøå"));
  expect(await page.evaluate(() => document.fonts.check('700 24px "Schibsted Grotesk Variable"', "Ryddæøå"))).toBe(true);
  expect(fonts.length).toBeGreaterThan(0);
  expect(external).toEqual([]);
});

test("sidemeny: symbol og ordmerke uten boks; menykolonnen når hele dokumenthøyden", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await open(page, "#/settings", "nb");
  const brand = page.locator("header .brand");
  await expect(brand.locator("svg.logo")).toBeVisible();
  await expect(brand.locator(".name")).toHaveText("Rydd");
  expect(await brand.locator("span.logo").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  expect(await page.locator(".app").evaluate((e) => getComputedStyle(e).backgroundImage)).toContain("linear-gradient");
  // Aktiv navigasjon: fylt ikon + aria-current
  await expect(page.locator("nav a[aria-current=page] svg.icon.filled")).toHaveCount(1);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.locator(".app").evaluate((e) => getComputedStyle(e).backgroundImage)).not.toContain("gradient(to right");
});

test("bevegelse: sidebytte toner inn, men ikke ved redusert bevegelse", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "#/settings", "nb");
  expect(await page.locator("main > *").first().evaluate((e) => getComputedStyle(e).animationName)).toBe("view-in");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dur-1").trim())).toBe("90ms");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => { location.hash = "#/trash"; });
  await page.locator("h1").first().waitFor();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dur-1").trim())).toBe("0ms");
  const anim = await page.locator("main > *").first().evaluate((e) => ({ d: getComputedStyle(e).animationDuration, n: getComputedStyle(e).animationName }));
  expect(anim.n === "none" || parseFloat(anim.d) < 0.001).toBe(true);
});

for (const scheme of ["light", "dark"] as const) {
  for (const [vp, size] of [["bred", { width: 1280, height: 800 }], ["smal", { width: 360, height: 740 }]] as const) {
    test(`galleri V2 (tomme tilstander, skjelett, scene, bannere): axe ${scheme} ${vp}, ingen horisontal rulling`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto("/?gallery");
      await page.locator(".v2 .empties").waitFor();
      await axe(page, `galleri ${scheme} ${vp}`, ".v2"); // galleriets eldre flislinje har egne funn (label-content-name-mismatch), utenfor V2-omfanget
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  }
}

test("galleri V2: pseudo-lokale og høykontrast (forced-colors) beholder kontur og tekst", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => { try { localStorage.setItem("fjell.language", "pseudo"); } catch { /* ignorer */ } });
  await page.goto("/?gallery");
  await page.locator(".v2 .empties").waitFor();
  const b = await page.locator(".v2 .skels .block").evaluate((e) => getComputedStyle(e).borderTopWidth);
  expect(parseFloat(b)).toBeGreaterThan(0);
  expect(await page.locator(".v2 .contours path.acc").first().evaluate((e) => getComputedStyle(e).stroke)).not.toBe("none");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  // Scenens knapper: kant synlig
  expect(parseFloat(await page.locator(".v2 .stage .btn").first().evaluate((e) => getComputedStyle(e).borderTopWidth))).toBeGreaterThan(0);
});

for (const lang of ["nb", "en"] as const) {
  test(`smal topp (390 px, ${lang}): valgene på én rad, lav topp, navn og trykkflater beholdt`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "#/", lang);
    const m = await page.evaluate(() => {
      const box = (e: Element) => e.getBoundingClientRect();
      const links = [...document.querySelectorAll("header.side nav a")].map(box);
      const all = [...document.querySelectorAll("header.side a, header.side button")].map(box);
      return {
        height: box(document.querySelector("header.side")!).height,
        rows: new Set(links.map((b) => Math.round(b.top))).size,
        links: links.length,
        minTarget: Math.min(...all.map((b) => b.height)),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(m.links).toBe(5);
    expect(m.rows).toBe(1);
    expect(m.height).toBeLessThanOrEqual(110);
    expect(m.minTarget).toBeGreaterThanOrEqual(40);
    expect(m.overflow).toBeLessThanOrEqual(0);
    // Teksten på hurtigtastknappen er skjult, men knappen virker og har fortsatt navn.
    await page.getByRole("button", { name: lang === "nb" ? "Hurtigtaster" : "Shortcuts" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
}

test("store tall: kommaet i overskriftsskriften er smalt, ikke like bredt som et siffer", async ({ page }) => {
  await open(page, "#/", "nb");
  await seedScan(page);
  await go(page, "#/");
  await page.evaluate(() => document.fonts.ready);
  const widths = await page.evaluate(() => {
    const out: { comma: number; digit: number }[] = [];
    const walk = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const at = n.textContent!.search(/\d,\d/);
      if (at < 0 || !getComputedStyle(n.parentElement!).fontFamily.startsWith('"Schibsted')) continue;
      const w = (i: number) => { const r = document.createRange(); r.setStart(n!, i); r.setEnd(n!, i + 1); return r.getBoundingClientRect().width; };
      out.push({ comma: w(at + 1), digit: w(at) });
    }
    return out;
  });
  expect(widths.length).toBeGreaterThan(0);
  for (const w of widths) expect(w.comma).toBeLessThan(w.digit * 0.7);
});

test("tilbakelenkene har like høy trykkflate som en knapp, på PC og mobil", async ({ page }) => {
  await open(page);
  for (const [w, h] of [[1280, 800], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const hash of ["#/review", "#/group/1", "#/people", "#/rules", "#/cards"]) {
      await go(page, hash);
      const back = page.locator("a.back");
      await expect(back).toBeVisible();
      const l = (await back.boundingBox())!;
      const t = (await page.locator("h1").boundingBox())!;
      expect(l.height, `${hash} ${w}`).toBeGreaterThanOrEqual(39.5);
      // Trykkflaten ligger ikke oppå tittelen under (i Rask opprydding står de ved siden av hverandre).
      expect(l.y + l.height <= t.y + 1 || l.x + l.width <= t.x, `${hash} ${w}`).toBe(true);
    }
  }
});
