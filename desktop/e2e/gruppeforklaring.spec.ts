// Forklaringen over grupper: «Identiske filer» bare for eksakte kopier, aldri for bilder som bare ligner.
import { expect, test } from "@playwright/test";
import { go, open, seedScan } from "./helpers";

const EXACT = "Identiske filer";
const VISUAL = /Nesten like bilder\. Filene er forskjellige/;

test("like bilder kalles aldri identiske filer, verken i Gjennomgang eller i gruppen", async ({ page }) => {
  await open(page);
  await seedScan(page);
  for (const [kind, own, other] of [["exact_dup", EXACT, VISUAL], ["visual_dup", VISUAL, EXACT]] as const) {
    await go(page, `#/review/${kind}`);
    await expect(page.getByText(own).first()).toBeVisible();
    await expect(page.getByText(other)).toHaveCount(0);
    await page.locator('a[href^="#/group/"]').first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Gruppe" })).toBeVisible();
    await expect(page.getByText(own).first()).toBeVisible();
    await expect(page.getByText(other)).toHaveCount(0);
  }
});
