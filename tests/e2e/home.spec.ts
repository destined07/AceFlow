import { expect, test } from "@playwright/test";

test("homepage renders the AceFlow foundation, phase 2 status, and reads the real API", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("button", { name: "Try demo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
  await expect(page).toHaveTitle(/AceFlow/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("A syllabus in.");
  await expect(page.getByText("Plan, Visualise, and Ace.").first()).toBeVisible();
  await expect(page.getByText("Phase 2 · graph + concept pages", { exact: true })).toBeVisible();
  await expect(page.getByText("Phase 0 · foundation", { exact: true })).toBeVisible();
  await expect(page.getByText("Phase 0 is complete:", { exact: false })).toBeVisible();

  // This only passes when the FastAPI process is actually running.
  await expect(page.getByText("API healthy")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("fake", { exact: true })).toBeVisible();

  const studioLink = page.getByRole("link", { name: /Open the studio/i });
  await expect(studioLink).toHaveAttribute("href", "/studio");
  await studioLink.click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByRole("heading", { level: 1, name: /studio/i })).toBeVisible();
});
