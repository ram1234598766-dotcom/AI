import { expect, test } from "@playwright/test";

test("loads the workspace and saves a study note locally", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /make every study/i })).toBeVisible();
  await page.getByRole("button", { name: /study notes/i }).first().click();
  await page.getByLabel("Note title").fill("E2E test note");
  await page.getByLabel("Note content").fill("A temporary note for browser testing.");
  await page.getByRole("button", { name: /save note/i }).click();
  await expect(page.getByText("E2E test note")).toBeVisible();
});

test("reports that actual local model inference is not connected", async ({ page }) => {
  await page.goto("/#/ai");
  await expect(page.getByText("Not installed")).toBeVisible();
  await expect(page.getByText("Not active")).toBeVisible();
});
