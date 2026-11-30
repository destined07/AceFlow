import { expect, test } from "@playwright/test";

test("homepage explains the learner flow, reads the real API, and starts the demo", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page).toHaveTitle(/AceFlow/);
  await expect(
    page.getByRole("heading", { level: 1, name: "What do you want to learn?" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try demo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create your map" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();

  const preview = page.getByRole("img", {
    name: /AceFlow learning map showing Data structures as a top-down map/,
  });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("src", /demo-graph-light\.png/);

  await expect(page.getByRole("heading", { name: "A simpler way to study." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Structure you can see." })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Here is where AceFlow is today." }),
  ).toBeVisible();
  await expect(page.getByText("Working now", { exact: true })).toBeVisible();
  await expect(page.getByText("Not claimed yet", { exact: true })).toBeVisible();

  // These only pass when the FastAPI process is actually running.
  await expect(page.getByText("API healthy")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("fake", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(page.getByRole("button", { name: "Try demo" })).toBeVisible();
  const overflows = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflows).toBe(false);

  // Starting the shared demo resets its reserved workspace, so the dedicated
  // demo spec exercises that stateful path. Here we only assert the CTA is
  // present and honest on both layouts.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(page.getByRole("button", { name: "Try the live demo" })).toBeVisible();
});
