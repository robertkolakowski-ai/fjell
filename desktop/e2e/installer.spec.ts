// «Installer på PC» (nettsiden rydd.kolakowski.no): knappen finnes i nettleseren, peker på /download (Vercel sender videre til
// GitHub), og vises ikke i selve appen (se src/bridge/runtime.test.ts). Knappen er en vanlig lenke: appen gjør ingen nettverkskall for den.
import { expect, test } from "@playwright/test";
import { go, open } from "./helpers";

test("nettsiden har knappen «Installer på PC» som lenke til /download", async ({ page }) => {
  await open(page, "#/");
  const nav = page.getByRole("banner");
  const link = nav.getByRole("link", { name: /Installer på PC/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/download");
  await expect(link).toContainText("For Windows 10 og 11");
});

test("nettsiden sier at den er en demo: melding i oppstarten og på Hjem, merke ved navnet på alle skjermer", async ({ page }) => {
  const note = page.getByText("Dette er en demo med eksempelbilder.");
  await open(page, "#/onboarding");
  await expect(note).toBeVisible();
  await go(page, "#/home");
  await expect(note).toBeVisible();
  for (const hash of ["#/home", "#/review", "#/search", "#/trash", "#/settings"]) {
    await go(page, hash);
    await expect(page.getByRole("banner").getByText("Demo", { exact: true })).toBeVisible();
  }
  await expect(note).toHaveCount(0);
});

test("i selve appen (Tauri) finnes verken demo-merke, demo-melding eller installasjonsknapp", async ({ page }) => {
  await page.route("**/src/bridge/runtime.ts*", (r) => r.fulfill({ contentType: "text/javascript", body: "export function isDesktopApp() { return true; }" }));
  await open(page, "#/home");
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(page.getByText(/^Demo$|Dette er en demo/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Installer på PC/ })).toHaveCount(0);
});
