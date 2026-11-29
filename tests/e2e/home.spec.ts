import { expect, test } from "@playwright/test";

test("homepage renders the AceFlow foundation and reads the real API", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle(/AceFlow/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("A syllabus in.");
  await expect(page.getByText("Plan, Visualise, and Ace.").first()).toBeVisible();
  await expect(page.getByText("Phase 0 · foundation", { exact: true })).toBeVisible();

  // This only passes when the FastAPI process is actually running.
  await expect(page.getByText("API healthy")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("fake", { exact: true })).toBeVisible();
});
