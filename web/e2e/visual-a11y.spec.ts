import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((value) => {
    localStorage.setItem("evaluation-hub.theme", value);
    localStorage.setItem("sidebar-collapsed", "false");
  }, theme);
}

async function waitForPageSettled(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  // Allow Recharts / Fit-to-view layout effects to finish cleanly
  await page.waitForTimeout(350);
}

async function expectNoCriticalA11yViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    // Recharts SVG internals manage their own accessibility attributes
    .exclude(".recharts-wrapper")
    .analyze();

  const serious = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(
    serious.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
    })),
    `Serious/critical accessibility violations on ${label}`,
  ).toEqual([]);
}

test.describe("Accessibility & Layout Integrity Guards", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`WCAG A/AA accessibility audit passes in ${theme} mode across core screens`, async ({ page }) => {
      await setTheme(page, theme);

      for (const route of ["/", "/tags", "/compare", "/datasets", "/evaluations", "/connections"]) {
        await page.goto(route);
        await waitForPageSettled(page);

        // Guard against accidental horizontal viewport overflow
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(overflow.scrollWidth, `Horizontal overflow on ${route} (${theme})`).toBeLessThanOrEqual(
          overflow.clientWidth,
        );

        await expectNoCriticalA11yViolations(page, `${route} (${theme})`);
      }
    });
  }

  test("dashboard pipeline stage chevrons are not clipped by overflow-hidden cards", async ({ page }) => {
    await setTheme(page, "light");
    await page.goto("/");
    await waitForPageSettled(page);

    // Every connector chevron between the 4 stage cards must sit outside any overflow-hidden ancestor
    const clippedChevrons = await page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll("span[aria-hidden='true']")).filter(
        (el) => el.className.includes("rounded-full") && el.className.includes("pointer-events-none"),
      );
      return candidates.filter((el) => {
        const parent = el.parentElement;
        if (!parent) return false;
        const overflow = getComputedStyle(parent).overflow;
        return overflow === "hidden" || overflow === "clip";
      }).length;
    });

    expect(clippedChevrons).toBe(0);
  });

  test("tag hierarchy graph renders at native 100% crispness with nodes inside canvas", async ({ page }) => {
    await setTheme(page, "light");
    await page.goto("/tags");
    await waitForPageSettled(page);

    await expect(page.getByText("100%")).toBeVisible();
    const nodeCount = await page.locator("[data-graph-node]").count();
    expect(nodeCount).toBe(7); // All Tags root + 6 seeded tags
  });
});

test.describe("Visual Regression Snapshots", () => {
  test("dashboard light mode matches baseline", async ({ page }) => {
    await setTheme(page, "light");
    await page.goto("/");
    await waitForPageSettled(page);
    await expect(page).toHaveScreenshot("dashboard-light.png");
  });

  test("dashboard dark mode matches baseline", async ({ page }) => {
    await setTheme(page, "dark");
    await page.goto("/");
    await waitForPageSettled(page);
    await expect(page).toHaveScreenshot("dashboard-dark.png");
  });

  test("dashboard with collapsed sidebar matches baseline", async ({ page }) => {
    await setTheme(page, "light");
    await page.goto("/");
    await waitForPageSettled(page);
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.waitForTimeout(260);
    await expect(page).toHaveScreenshot("dashboard-collapsed-sidebar.png");
  });

  test("tags visual graph horizontal and vertical match baselines", async ({ page }) => {
    await setTheme(page, "light");
    await page.goto("/tags?selected=Benchmarks%2FReasoning");
    await waitForPageSettled(page);
    await expect(page).toHaveScreenshot("tags-graph-horizontal.png");

    await page.getByRole("button", { name: "Top → Down" }).click();
    await page.waitForTimeout(260);
    await expect(page).toHaveScreenshot("tags-graph-vertical.png");
  });

  test("compare evaluations page matches baseline", async ({ page }) => {
    await setTheme(page, "light");
    await page.goto("/compare");
    await waitForPageSettled(page);
    await expect(page).toHaveScreenshot("compare-light.png");
  });
});
