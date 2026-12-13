// «Installer på PC» (nettsiden rydd.kolakowski.no): knappen finnes i nettleseren, peker på /download (Vercel sender videre til
// GitHub), og vises ikke i selve appen (se src/bridge/runtime.test.ts). Knappen er en vanlig lenke: appen gjør ingen nettverkskall for den.
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("nettsiden har knappen «Installer på PC» som lenke til /download", async ({ page }) => {
  await open(page, "#/");
  const nav = page.getByRole("banner");
  const link = nav.getByRole("link", { name: /Installer på PC/ });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/download");
  await expect(link).toContainText("For Windows 10 og 11");
});
