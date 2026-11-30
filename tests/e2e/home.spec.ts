import { expect, test } from "@playwright/test";

test("homepage explains the product, reads the real API, and starts the demo", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("button", { name: "Try demo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
  await expect(page).toHaveTitle(/AceFlow/);

  await expect(
    page.getByRole("heading", { level: 1, name: /Turn a syllabus into a concept map you can follow/ }),
  ).toBeVisible();
  await expect(page.getByText("Plan → Visualise → Ace").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Plan", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Visualise", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ace", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Structure you can inspect." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Phase 2 is ready to explore." })).toBeVisible();

  const preview = page.getByRole("img", {
    name: /AceFlow demo graph showing Data structures as a top-down prerequisite DAG/,
  });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("src", /demo-graph\.png/);

  await expect(page.getByRole("button", { name: "Try the live demo" })).toBeVisible();

  // This only passes when the FastAPI process is actually running.
  await expect(page.getByText("API healthy")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("fake", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try the live demo" })).toBeVisible();
  await expect(preview).toBeVisible();
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflows).toBe(false);
});
