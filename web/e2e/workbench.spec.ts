import { expect, type Page, test } from "@playwright/test";

function trackRuntimeErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
  });
  return errors;
}

test.describe("Analytics Studio Workbench Flows", () => {
  test("dashboard renders pipeline stages, benchmark chart, leaderboard, and telemetry cleanly", async ({ page }) => {
    const errors = trackRuntimeErrors(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Analytics Studio" })).toBeVisible();
    await expect(page.getByText("Curate Datasets")).toBeVisible();
    await expect(page.getByText("Model Connections")).toBeVisible();
    await expect(page.getByText("Inference Runs").first()).toBeVisible();
    await expect(page.getByText("Evaluations").first()).toBeVisible();
    await expect(page.getByText("Model Benchmark Comparison")).toBeVisible();
    await expect(page.getByText("Leaderboard · accuracy")).toBeVisible();
    await expect(page.getByText("Qwen3-32B Judge Eval").first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("collapsed sidebar keeps crisp icon rail targets, active styling, and tooltips", async ({ page }) => {
    await page.goto("/");
    const collapseBtn = page.getByRole("button", { name: "Collapse sidebar" });
    await collapseBtn.click();

    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();

    const navLinks = page.locator("aside nav a");
    const count = await navLinks.count();
    expect(count).toBeGreaterThanOrEqual(9);

    const boxes: Array<{ top: number; bottom: number; width: number; height: number; color: string }> = [];
    for (let i = 0; i < count; i++) {
      const link = navLinks.nth(i);
      const box = await link.boundingBox();
      expect(box).not.toBeNull();
      if (!box) continue;
      // Guard against Radix Slot stripping NavLink className (inline unstyled link regression)
      expect(box.width).toBeGreaterThanOrEqual(36);
      expect(box.height).toBeGreaterThanOrEqual(36);
      const color = await link.evaluate((el) => getComputedStyle(el).color);
      expect(color).not.toBe("rgb(0, 0, 238)");
      boxes.push({ top: box.y, bottom: box.y + box.height, width: box.width, height: box.height, color });
    }

    // Verify no vertical overlap between adjacent nav links
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
    }

    // Hovering a collapsed icon reveals its tooltip
    await page.locator("aside nav a[aria-label='Tags']").hover();
    await expect(page.getByRole("tooltip")).toContainText("Tags");

    // Re-expand restores text labels
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
  });

  test("theme preference toggles light/dark and persists across reload", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.getByRole("button", { name: "Light", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });

  test("command palette opens with Ctrl+K and navigates to Compare", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Analytics Studio" })).toBeVisible();
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder(/Jump to pages/i).fill("Compare");
    await dialog
      .getByRole("option", { name: /Compare/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/compare/);
    await expect(page.getByRole("heading", { name: "Compare Evaluations" })).toBeVisible();
  });

  test("visual tag graph supports orientation toggle, lineage inspection, and tag create/delete", async ({ page }) => {
    const errors = trackRuntimeErrors(page);
    await page.goto("/tags");

    await expect(page.getByRole("heading", { name: "Tags" })).toBeVisible();
    await expect(page.getByRole("button", { name: /All Tags/i })).toBeVisible();
    await expect(page.locator("[data-graph-node]").first()).toBeVisible();

    // Select a node and inspect lineage + matching dataset
    await page
      .getByRole("button", { name: /Reasoning/i })
      .first()
      .click();
    await expect(page.getByRole("navigation", { name: "Tag lineage" })).toContainText("Benchmarks");
    await expect(page.getByRole("navigation", { name: "Tag lineage" })).toContainText("Reasoning");
    await expect(page.getByRole("link", { name: /gsm-mini-reasoning/i })).toBeVisible();

    // Switch orientation to Top -> Down and back to Left -> Right
    await page.getByRole("button", { name: "Top → Down" }).click();
    await page.getByRole("button", { name: "Left → Right" }).click();

    // Switch to Tree List and back to Graph
    await page.getByRole("button", { name: "Tree List" }).click();
    await expect(page.getByText("Compact tree view")).toBeVisible();
    await page.getByRole("button", { name: "Graph" }).click();

    // Create a child sub-tag inline and verify it appears in the graph, then delete it to keep fixture clean
    await page.getByRole("button", { name: "Add sub-tag", exact: true }).click();
    await page.getByLabel("Tag name").fill("E2E-Temp");
    await page.getByRole("button", { name: "Create tag" }).click();
    await expect(page.getByRole("navigation", { name: "Tag lineage" })).toContainText("E2E-Temp");

    await page.getByRole("button", { name: "Actions for tag Benchmarks/Reasoning/E2E-Temp" }).click();
    await page.getByRole("menuitem", { name: /Delete tag/i }).click();
    await page.getByRole("button", { name: "Delete tag" }).click();
    await expect(page.getByRole("navigation", { name: "Tag lineage" })).not.toContainText("E2E-Temp");

    expect(errors).toEqual([]);
  });

  test("datasets catalog, 3-pane inspector, and all core pipeline routes load without errors", async ({ page }) => {
    const errors = trackRuntimeErrors(page);

    await page.goto("/datasets");
    await expect(page.getByRole("link", { name: "gsm-mini-reasoning" })).toBeVisible();
    await page.getByRole("link", { name: "gsm-mini-reasoning" }).click();
    await expect(page.getByText("Synthetic reasoning prompt #1").first()).toBeVisible();

    for (const [path, heading] of [
      ["/compare", "Compare Evaluations"],
      ["/evaluations", "Evaluations"],
      ["/inference", "Inference Runs"],
      ["/definitions", "Definitions"],
      ["/connections", "Connections"],
      ["/imports", "Imports"],
      ["/trash", "Trash"],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});
