// Flyttester (M7): onboarding, gruppe, kortmodus (kun tastatur), papirkurv. MockBridge uten ventetid.
import { expect, test } from "@playwright/test";
import { go, open, seedScan } from "./helpers";

test("onboarding: første funn, ryd, angre", async ({ page }) => {
  await open(page, "#/onboarding");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rydd bildene dine, trygt og rolig");
  await page.getByRole("button", { name: "Kom i gang" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Velg mapper");
  await page.getByRole("button", { name: "Start skanning" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("eksakte duplikater", { timeout: 15_000 });
  await page.getByRole("button", { name: /^Flytt \d+ til papirkurv/ }).click(); // under 50 bilder og 1 GB: ingen dialog
  await expect(page.getByRole("heading", { level: 1 })).toContainText("i papirkurven");
  await expect(page.getByText("kan frigjøres når du tømmer papirkurven")).toBeVisible();
  await expect(page.getByText(/frigjort/i)).toHaveCount(0); // ingen «frigjort» før permanent sletting
  await page.getByRole("button", { name: "Angre" }).click();
  await go(page, "#/");
  await expect(page.getByRole("link", { name: "Papirkurv (0)" })).toBeVisible();
});

test("gruppe: bytt keeper, flytt, angre", async ({ page }) => {
  await open(page, "#/");
  await page.locator("h1").first().waitFor(); // Hjem viser «Rask opprydding» først etter skann; gruppevisningen trenger ikke det
  await go(page, "#/group/1");
  const best = page.locator("li", { has: page.getByText("Beste", { exact: true }) });
  await expect(best).toHaveCount(1);
  await expect(best).toContainText("Bilde 1 av 3");
  // Uten ekte miniatyrer (plassholdere) er bytte av keeper ikke synlig i DOM; vi sjekker at kallet fullføres og gruppen er intakt.
  await page.getByRole("button", { name: "Gjør dette til beste" }).nth(1).click();
  await expect(page.getByRole("button", { name: "Gjør dette til beste" })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Gjør dette til beste" }).first()).toBeEnabled();
  await page.getByRole("button", { name: "Gjør dette til beste" }).nth(1).focus();
  await page.keyboard.press("Tab");
  await page.locator(".items").focus();
  await page.keyboard.press("2"); // tast 1–9 gjelder også (bare med fokus i gruppeområdet)
  await expect(page.getByRole("button", { name: "Gjør dette til beste" })).toHaveCount(2);
  await expect(best).toContainText("Bilde 1 av 3");
  await expect(page.getByRole("button", { name: "Behold dette, flytt 2 til papirkurv" })).toBeVisible();
  await page.getByRole("button", { name: "Behold dette, flytt 2 til papirkurv" }).click();
  await expect(page.getByText("Gruppen er ferdig. 2 bilder i papirkurven.")).toBeVisible();
  await page.getByRole("button", { name: "Angre" }).click();
  await expect(page.getByRole("button", { name: "Behold dette, flytt 2 til papirkurv" })).toBeVisible();
  await page.getByRole("button", { name: "Behold alle" }).click();
  await expect(page).toHaveURL(/#\/review$/);
});

test("gruppe: detaljpanelet viser filnavn, mappe, dato og oppløsning", async ({ page }) => {
  await open(page, "#/");
  await go(page, "#/group/1");
  const panel = page.getByRole("complementary");
  await expect(panel.getByText(/\.(jpg|png|heic)$/i).first()).toBeVisible();
  await expect(panel.getByText(/^Mappe: /).first()).toBeVisible();
  await expect(panel.getByText(/^Tatt /).first()).toBeVisible();
  await expect(panel.getByText(/^4\s?000 × 3\s?000 piksler$/).first()).toBeVisible();
});

test("gruppe: bildene får hele bredden på 1280 punkter, stående bilder blir høye og knappene synes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "#/");
  const box = (sel: string) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, top: r.top, bottom: r.bottom }; });
  await go(page, "#/group/1"); // tre liggende bilder
  await expect(page.locator(".items img")).toHaveCount(3);
  const land = await box(".item .img");
  expect(land.w).toBeGreaterThan(270);
  expect(land.w / land.h).toBeCloseTo(4 / 3, 1);
  expect((await box(".panel")).top).toBeGreaterThan((await box(".scene")).bottom);
  await go(page, "#/group/3"); // to stående og ett liggende
  await expect.poll(async () => (await box(".item .img")).h).toBeGreaterThan(330);
  expect((await box(".item .img")).w).toBeGreaterThan(270);
  await expect(page.getByRole("button", { name: "Gjør dette til beste" }).first()).toBeInViewport({ ratio: 1 });
  const bar = await page.getByRole("button", { name: "Behold alle" }).evaluate((e) => e.getBoundingClientRect().top);
  expect((await box(".acts")).bottom).toBeLessThan(bar);
});

test("gruppe: detaljpanelet står ved siden av scenen når det er plass til begge", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await open(page, "#/");
  await go(page, "#/group/1");
  const [scene, panel] = await Promise.all([".scene", ".panel"].map((s) => page.locator(s).boundingBox()));
  expect(panel!.x).toBeGreaterThan(scene!.x + scene!.width);
  expect(scene!.width).toBeGreaterThan(1050); // bildene bruker den brede skjermen
  // Hovedknappen i bunnlinjen følger innholdets høyre kant.
  const primary = await page.getByRole("button", { name: /^Behold dette, flytt/ }).boundingBox();
  expect(Math.abs(primary!.x + primary!.width - (panel!.x + panel!.width))).toBeLessThan(2);
});

test("kortmodus kun med tastatur", async ({ page }) => {
  await open(page, "#/cards");
  const left = page.locator('.cards p.muted[aria-hidden="true"]');
  await expect(left).toBeVisible();
  const n0 = Number((await left.textContent())!.match(/\d+/)![0]);
  // Fokus til kortet med Tab (aldri mus).
  const deck = page.getByRole("group", { name: /Forslag/ });
  for (let i = 0; i < 15 && !(await deck.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(deck).toBeFocused();
  await page.keyboard.press("F1");
  await expect(page.getByRole("dialog", { name: "Hurtigtaster i kortmodus" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("ArrowUp"); // papirkurv
  await expect(left).toHaveText(`${n0 - 1} igjen`);
  await page.keyboard.press("ArrowLeft"); // behold
  await expect(left).toHaveText(`${n0 - 2} igjen`);
  await page.keyboard.press("ArrowRight"); // hopp over: antall uendret
  await expect(left).toHaveText(`${n0 - 2} igjen`);
  await page.keyboard.press("Space"); // zoom
  await expect(page.locator(".deck.zoom")).toHaveCount(1);
  await page.keyboard.press("Space");
  await page.keyboard.press("Control+z"); // angre behold
  await expect(left).toHaveText(`${n0 - 1} igjen`);
  await page.keyboard.press("Delete"); // papirkurv
  await expect(left).toHaveText(`${n0 - 2} igjen`);
  // Gå gjennom resten med tastatur til bunken er tom.
  for (let i = 0; i < 60 && (await page.getByRole("heading", { name: "Ingen flere kort" }).count()) === 0; i++) {
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(10);
  }
  await expect(page.getByRole("heading", { name: "Ingen flere kort" })).toBeVisible();
  await expect(page.getByText(/Du flyttet \d+ bilde/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Angre siste" })).toBeVisible();
  // Avslutningen sier hvor mye som ble flyttet, uten å påstå at plassen er frigjort, og viser neste steg.
  await expect(page.getByText(/^[\d,.\s]+[kMG]?B flyttet til papirkurven$/)).toBeVisible();
  await expect(page.getByText(/Plassen frigjøres først når du tømmer den/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Til Hjem" })).toBeVisible();
  await page.getByRole("button", { name: "Åpne papirkurven" }).click();
  await expect(page).toHaveURL(/#\/trash$/);
  // Vent til Papirkurv er tegnet: ellers kan neste adressebytte komme før kortmodus er lukket.
  await expect(page.getByRole("heading", { level: 1, name: "Papirkurv" })).toBeVisible();
  // Ny runde uten forslag igjen: ingen «Du flyttet 0 bilder», bare veien til Hjem.
  await go(page, "#/cards");
  await expect(page.getByText("Det er ingen forslag å gå gjennom nå.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Åpne papirkurven" })).toHaveCount(0);
  await page.getByRole("button", { name: "Til Hjem" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hjem" })).toBeFocused();
});

test("papirkurv: angre (gjenopprett) og tøm med bekreftelse", async ({ page }) => {
  await open(page, "#/review/blurry");
  await page.getByRole("button", { name: "Velg alle" }).click();
  await page.getByRole("button", { name: /^Flytt 6 til papirkurv/ }).click();
  await expect(page.getByText("6 flyttet")).toBeVisible();
  await page.getByRole("button", { name: "Angre" }).click(); // gjenoppretter
  await expect(page.getByRole("button", { name: "Velg alle" })).toBeVisible();
  await page.getByRole("button", { name: "Velg alle" }).click();
  await page.getByRole("button", { name: /^Flytt 6 til papirkurv/ }).click();
  await expect(page.getByText("6 flyttet")).toBeVisible();
  await go(page, "#/trash");
  await expect(page.locator(".summary")).toBeVisible();
  await page.getByRole("button", { name: "Tøm papirkurv …" }).click();
  const dlg = page.getByRole("dialog", { name: "Tøm papirkurven" });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "Avbryt" }).click(); // avbryt endrer ingenting
  await expect(page.locator(".summary")).toContainText("6 bilder");
  await page.getByRole("button", { name: "Tøm papirkurv …" }).click();
  await dlg.getByRole("radio", { name: "Slett permanent" }).check();
  await dlg.getByRole("button", { name: "Fortsett" }).click();
  const perm = page.getByRole("dialog", { name: "Dette kan ikke angres" });
  await expect(perm).toBeVisible();
  const go6 = perm.getByRole("button", { name: "Slett 6 permanent" });
  await expect(go6).toBeDisabled(); // krever avkrysning
  await perm.getByRole("checkbox").check();
  await go6.click();
  await expect(page.locator(".done").getByText(/er permanent slettet/)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /er permanent slettet/ }).first()).toBeAttached();
  await expect(page.getByRole("heading", { name: "Papirkurven er tom" })).toBeVisible();
  await expect(page.getByText(/De blir liggende til du selv tømmer papirkurven/)).toBeVisible();
});

for (const [w, h] of [[390, 844], [390, 664], [320, 568], [480, 520], [1280, 800]] as const) {
  test(`Rask opprydding ${w}x${h}: beslutningsknappene er synlige uten rulling, og bildet er synlig over dem`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page, "#/", "nb");
    await seedScan(page);
    for (const kind of ["exact_dup", "blurry", "series", "rule"]) {
      await go(page, `#/cards/${kind}`);
      const actions = page.locator(".work .actions");
      await actions.waitFor();
      for (const name of ["Behold", "Papirkurv", "Hopp over"]) await expect(actions.getByRole("button", { name }), `${kind}: ${name}`).toBeInViewport({ ratio: 1 });
      const [photo, bar] = [await page.locator(".front .ph").boundingBox(), await actions.boundingBox()];
      expect(photo!.y + photo!.height, `${kind}: bildet ligger over knappene`).toBeLessThanOrEqual(bar!.y);
      // offsetHeight: inngangsanimasjonen skalerer kortet, så boundingBox kan være litt for liten.
      expect(await page.locator(".front .ph").evaluate((e) => (e as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(160);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
  });
}

test("papirkurven viser antall og størrelse én gang", async ({ page }) => {
  await open(page, "#/");
  await seedScan(page);
  await go(page, "#/review/blurry");
  await page.getByRole("button", { name: "Velg alle" }).click();
  await page.getByRole("button", { name: /^Flytt \d+/ }).click();
  await expect(page.getByText(/flyttet/).first()).toBeVisible();
  await go(page, "#/trash");
  await expect(page.locator(".trash").getByText(/^\d+ bilder · .+ kan frigjøres$/)).toHaveCount(1);
  await expect(page.locator(".trash").getByText(/kan frigjøres/i)).toHaveCount(1);
});
