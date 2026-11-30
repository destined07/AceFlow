import { expect, test } from "@playwright/test";

import { E2E_API_URL } from "./e2e-env";

const RESET_CHECK_TEXT = [
  "This document exists only to verify that the guided demo keeps changes until reset.",
  "It contains enough characters to satisfy syllabus ingestion while staying synthetic.",
].join(" ");

const REAL_CHECK_TEXT = [
  "This document belongs to a separate registered user and must remain invisible to the demo.",
  "It contains enough characters to satisfy syllabus ingestion while identifying a real workspace.",
].join(" ");

test("demo: isolated seeded workspace, learning pages, reset, re-entry, and mobile drawer", async ({
  browser,
  page,
}) => {
  page.setDefaultTimeout(20_000);

  // A fresh browser has no session and cannot reach authenticated reads.
  expect((await page.request.get(`${E2E_API_URL}/api/auth/me`)).status()).toBe(401);

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Try demo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();

  const registrations: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/auth/register") && request.method() === "POST") {
      registrations.push(request.url());
    }
  });

  await page.getByRole("button", { name: "Try demo" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByText("Demo workspace", { exact: true })).toBeVisible();
  await expect(page.getByText(/Demo session active/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign up" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Learn" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My maps" })).toBeVisible();
  expect(registrations).toEqual([]);

  const meResponse = await page.request.get(`${E2E_API_URL}/api/auth/me`);
  expect(meResponse.ok()).toBeTruthy();
  expect(await meResponse.json()).toMatchObject({
    email: "demo@aceflow.example",
    is_demo: true,
  });

  const seededGraphs = await page.request.get(`${E2E_API_URL}/api/graphs`);
  expect(seededGraphs.ok()).toBeTruthy();
  const graphs = await seededGraphs.json();
  expect(graphs).toHaveLength(1);
  expect(graphs[0].title).toBe("Demo · Data structures foundations");

  const seededDetail = await page.request.get(
    `${E2E_API_URL}/api/graphs/${encodeURIComponent(graphs[0].id)}`,
  );
  expect(seededDetail.ok()).toBeTruthy();
  const seeded = await seededDetail.json();
  expect(seeded.nodes).toHaveLength(10);
  expect(seeded.edges).toHaveLength(5);
  expect(seeded.edges.every((edge: { status: string }) => edge.status === "accepted")).toBe(true);
  const seededDocumentId = seeded.document.id as string;
  const seededDocumentIds = new Set<string>(
    (await (await page.request.get(`${E2E_API_URL}/api/syllabi`)).json()).map(
      (document: { id: string }) => document.id,
    ),
  );
  expect(seededDocumentIds.has(seededDocumentId)).toBe(true);
  const linkedListTraversal = seeded.nodes.find(
    (node: { title: string }) => node.title === "Linked list traversal",
  );
  expect(linkedListTraversal).toBeTruthy();
  expect(
    seeded.nodes.some(
      (node: { title: string; source_span: { quote: string } | null }) =>
        node.title === "Tree traversals" &&
        node.source_span?.quote ===
          "Visit nodes with preorder, inorder, and postorder strategies.",
    ),
  ).toBe(true);

  // Changes made in the demo persist for the session.
  const ingested = await page.request.post(`${E2E_API_URL}/api/syllabi/text`, {
    data: { title: "Demo reset check", text: RESET_CHECK_TEXT },
  });
  expect(ingested.ok()).toBeTruthy();
  await page.reload();
  const persistedDocuments = await page.request.get(`${E2E_API_URL}/api/syllabi`);
  const persisted = (await persistedDocuments.json()) as { id: string }[];
  expect(persisted).toHaveLength(seededDocumentIds.size + 1);
  expect(persisted.some((document) => !seededDocumentIds.has(document.id))).toBe(true);

  await page.getByRole("link", { name: /Demo · Data structures foundations/ }).first().click();
  await expect(
    page.getByRole("heading", { level: 1, name: /Demo · Data structures foundations/ }),
  ).toBeVisible();

  // Search and select, then dismiss and reopen the learning panel.
  await page.getByLabel("Search concepts").fill("Tree traversals");
  await page.getByRole("button", { name: "Locate Tree traversals" }).click();
  const learning = page.locator('[aria-label="Concept learning"]').first();
  await expect(learning).toContainText("Tree traversals");
  await expect(learning).toContainText(
    "Visit nodes with preorder, inorder, and postorder strategies.",
  );

  await page.locator(".react-flow__pane").dispatchEvent("click");
  await expect(page.locator('[aria-label="Concept learning"]')).toHaveCount(0);
  await page.getByLabel("Search concepts").fill("Tree traversals");
  await page.getByRole("button", { name: "Locate Tree traversals" }).click();
  await expect(learning).toContainText("Tree traversals");

  // Clicking a topic reveals its subtopics; ticks change node color and can be undone.
  await page.getByLabel("Search concepts").fill("Tree structures");
  await page.getByRole("button", { name: "Locate Tree structures", exact: true }).click();
  const topicPanel = page.locator('[aria-label="Concept learning"]').first();
  await expect(topicPanel).toContainText("Subtopics");
  await topicPanel.getByRole("button", { name: "Mark Binary search trees done" }).click();
  await expect(
    topicPanel.getByRole("button", { name: "Mark Binary search trees not done" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[aria-label="Concept Binary search trees, done"]')).toBeVisible();
  await topicPanel.getByRole("button", { name: "Hide" }).click();
  await expect(topicPanel.getByRole("button", { name: /Open subtopic/ })).toHaveCount(0);
  await topicPanel.getByRole("button", { name: "Show" }).click();
  await expect(
    topicPanel.getByRole("button", { name: "Open subtopic Binary search trees" }),
  ).toBeVisible();
  await topicPanel.getByRole("button", { name: "Mark Binary search trees not done" }).click();
  await expect(page.locator('[aria-label="Concept Binary search trees, done"]')).toHaveCount(0);

  // Prerequisite navigation stays inside the same learning panel.
  await page.getByLabel("Search concepts").fill("Tree traversals");
  await page.getByRole("button", { name: "Locate Tree traversals" }).click();
  await page
    .locator('[aria-label="Concept learning"]')
    .getByRole("region", { name: "Before this" })
    .getByRole("button", { name: /Linked list traversal/ })
    .click();
  await expect(page.locator('[aria-label="Concept learning"]')).toContainText(
    "Linked list traversal",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator('[aria-label="Concept learning"]')).toHaveCount(0);

  // The demo uses the same concept learning pages as a registered user.
  await page.getByLabel("Search concepts").fill("Tree traversals");
  await page.getByRole("button", { name: "Locate Tree traversals" }).click();
  await page.getByRole("link", { name: "Open full learning page" }).click();
  await expect(page).toHaveURL(/\/learn\//);
  await expect(page.getByRole("heading", { level: 1, name: "Tree traversals" })).toBeVisible();
  await expect(
    page.getByText("Visit nodes with preorder, inorder, and postorder strategies.", {
      exact: false,
    }),
  ).toBeVisible();
  await page
    .getByRole("region", { name: "Before this" })
    .getByRole("button", { name: /Linked list traversal/ })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Linked list traversal" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to learning map" }).click();
  await expect(page).toHaveURL(new RegExp(`concept=${linkedListTraversal.id}`));

  // A real user cannot see demo data, and the demo cannot see real data.
  const realContext = await browser.newContext();
  const realEmail = `demo-isolation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const realRegister = await realContext.request.post(`${E2E_API_URL}/api/auth/register`, {
    data: { email: realEmail, password: "isolation-pass-123" },
  });
  expect(realRegister.ok()).toBeTruthy();
  const realIngest = await realContext.request.post(`${E2E_API_URL}/api/syllabi/text`, {
    data: { title: "Real workspace isolation check", text: REAL_CHECK_TEXT },
  });
  expect(realIngest.ok()).toBeTruthy();

  const realGraphsResponse = await realContext.request.get(`${E2E_API_URL}/api/graphs`);
  expect(realGraphsResponse.ok()).toBeTruthy();
  const realGraphs = await realGraphsResponse.json();
  expect(realGraphs.map((graph: { title: string }) => graph.title)).not.toContain(
    "Demo · Data structures foundations",
  );
  expect(
    (await realContext.request.get(`${E2E_API_URL}/api/graphs/${graphs[0].id}`)).status(),
  ).toBeGreaterThanOrEqual(400);

  const demoDocuments = await page.request.get(`${E2E_API_URL}/api/syllabi`);
  const realDocuments = await realContext.request.get(`${E2E_API_URL}/api/syllabi`);
  const demoDocumentIds = new Set<string>(
    ((await demoDocuments.json()) as { id: string }[]).map((document) => document.id),
  );
  const realDocumentIds = new Set<string>(
    ((await realDocuments.json()) as { id: string }[]).map((document) => document.id),
  );
  expect(demoDocumentIds.has(seededDocumentId)).toBe(true);
  for (const documentId of demoDocumentIds) {
    expect(realDocumentIds.has(documentId)).toBe(false);
  }
  await realContext.close();

  // Reset restores the seeded workspace and revokes the previous session.
  const oldToken = (await page.context().cookies()).find(
    (cookie) => cookie.name === "aceflow_session",
  )?.value;
  expect(oldToken).toBeTruthy();

  const resetResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/demo/reset") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /demo@aceflow.example/ }).click();
  await page.getByRole("menuitem", { name: "Reset demo" }).click();
  expect((await resetResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByText("Demo workspace", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Demo · Data structures foundations/ }),
  ).toBeVisible();
  const resetDocuments = await page.request.get(`${E2E_API_URL}/api/syllabi`);
  const reset = (await resetDocuments.json()) as { id: string; filename: string }[];
  expect(reset).toHaveLength(1);
  expect(reset[0]?.filename).toBe("demo-syllabus.txt");
  expect(seededDocumentIds.has(reset[0]?.id ?? "")).toBe(false);

  const staleSession = await page.request.get(`${E2E_API_URL}/api/auth/me`, {
    headers: { Cookie: `aceflow_session=${oldToken}` },
  });
  expect(staleSession.status()).toBe(401);

  // On a narrow viewport the same panel renders as a dismissible drawer.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/graphs");
  await page.getByRole("link", { name: /Demo · Data structures foundations/ }).click();
  await page.getByLabel("Search concepts").fill("Binary search");
  await page.getByRole("button", { name: "Locate Binary search trees" }).click();
  const drawer = page.getByRole("dialog", { name: "Concept learning" });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("Binary search trees");
  await drawer.getByRole("button", { name: "Close concept" }).click();
  await expect(page.getByRole("dialog", { name: "Concept learning" })).toHaveCount(0);

  // Exit and re-entry recreate the same isolated seeded workspace.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: /demo@aceflow.example/ }).click();
  await page.getByRole("menuitem", { name: "Exit demo" }).click();
  await expect(page.getByRole("button", { name: "Try demo" })).toBeVisible();
  await page.getByRole("button", { name: "Try demo" }).click();
  await expect(page).toHaveURL(/\/studio$/);
  await expect(page.getByText("Demo workspace", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Demo · Data structures foundations/ }),
  ).toBeVisible();
});
