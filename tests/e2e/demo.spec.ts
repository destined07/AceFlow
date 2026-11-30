import { expect, test } from "@playwright/test";

import { E2E_API_URL } from "./e2e-env";

const RESET_CHECK_TEXT = [
  "This document exists only to verify that the guided demo keeps changes until reset.",
  "It contains enough characters to satisfy syllabus ingestion while staying synthetic.",
].join(" ");

test("demo: isolated seeded workspace, grouping, details, reset, and mobile drawer", async ({
  page,
}) => {
  page.setDefaultTimeout(20_000);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Try demo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();

  await page.getByRole("button", { name: "Try demo" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByText("Demo workspace")).toBeVisible();
  await expect(page.getByText("Demo session active")).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign up" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Demo · Data structures foundations/ }),
  ).toBeVisible();

  // Changes made in the demo persist for the session.
  const ingested = await page.request.post(`${E2E_API_URL}/api/syllabi/text`, {
    data: { title: "Demo reset check", text: RESET_CHECK_TEXT },
  });
  expect(ingested.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByRole("button", { name: "pasted-syllabus.txt" })).toBeVisible();

  await page.getByRole("link", { name: /Explore published graph/ }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: /Demo · Data structures/ })).toBeVisible();

  // Group headers collapse without duplicating nodes, and search reveals hidden concepts.
  await page.getByRole("button", { name: "Collapse Linear structures" }).click();
  await expect(page.getByRole("button", { name: "Expand Linear structures" })).toBeVisible();
  await page.getByLabel("Search concepts").fill("Tree traversals");
  await page.getByRole("button", { name: /Locate Tree traversals/ }).click();
  await expect(page.getByLabel("Concept details")).toContainText("Tree traversals");

  // Pane clicks dismiss the panel; selecting again reopens it on the same node.
  await page.locator(".react-flow__pane").dispatchEvent("click");
  await expect(page.getByLabel("Concept details")).toHaveCount(0);
  await page.getByRole("button", { name: /Locate Tree traversals/ }).click();
  await expect(page.getByLabel("Concept details")).toContainText("Tree traversals");

  await page.getByRole("button", { name: "Focus prerequisite Linked list traversal" }).click();
  await expect(page.getByLabel("Concept details")).toContainText("Linked list traversal");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Concept details")).toHaveCount(0);

  // Reset restores the seeded demo workspace and revokes the old session.
  const resetResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/demo/reset") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /demo@aceflow.example/ }).click();
  await page.getByRole("menuitem", { name: "Reset demo" }).click();
  expect((await resetResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByText("Demo workspace")).toBeVisible();
  await expect(page.getByRole("button", { name: "pasted-syllabus.txt" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Demo · Data structures foundations/ }),
  ).toBeVisible();

  // On a narrow viewport the same panel renders as a dismissible drawer.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/graphs");
  await page.getByRole("link", { name: /Demo · Data structures/ }).click();
  await page.getByLabel("Search concepts").fill("Binary search");
  await page.getByRole("button", { name: /Locate Binary search trees/ }).click();
  const drawer = page.getByRole("dialog", { name: "Concept details" });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("Binary search trees");
  await drawer.getByRole("button", { name: "Close details" }).click();
  await expect(page.getByRole("dialog", { name: "Concept details" })).toHaveCount(0);
});
