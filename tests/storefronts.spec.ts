import { expect, test } from "@playwright/test";

for (const [label, port] of [["retail", 3000], ["atelier", 3001], ["editorial", 3002]] as const) {
  test(`${label} filters, favorites, product details and demo enquiry work`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://localhost:${port}`);
    if (port === 3001) await expect(page.locator(".storefront")).toHaveAttribute("aria-busy", "false");
    const favicon = await page.locator('link[rel="icon"]').getAttribute("href");
    expect(favicon).toBeTruthy();
    const icon = await page.request.get(new URL(favicon!, page.url()).href);
    expect(icon.ok()).toBe(true);
    expect(icon.headers()["content-type"]).toContain("image/svg+xml");
    await expect(page.getByRole("heading", { name: "Ready for your forever", exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`${label}-desktop.png`), fullPage: true });
    await page.getByRole("searchbox", { name: "Search gowns", exact: true }).fill("Alba");
    await expect(page.getByRole("button", { name: "View Alba", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "View Celeste", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Save Alba", exact: true }).click();
    await expect(page.getByRole("button", { name: "Unsave Alba", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "View Alba", exact: true }).click();
    await page.getByLabel("Choose size").selectOption("10");
    await page.getByRole("button", { name: /Add to bag/ }).click();
    await page.getByRole("button", { name: "Place demo enquiry", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Demo enquiry received" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("no stock");
    expect(errors).toEqual([]);
  });
}

test("editorial discovery and silhouette shopping connect to the live filters", async ({ page }) => {
  await page.goto("http://localhost:3000");
  await page.getByRole("link", { name: /Discover lace/ }).click();
  await expect(page.getByRole("combobox", { name: "Filter by fabric" })).toHaveValue("Lace");
  await expect(page.getByRole("button", { name: "View Celeste", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View Alba", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear all filters", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search the edit", exact: true }).fill("Alba");
  await expect(page.getByRole("button", { name: "View Alba", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View Celeste", exact: true })).toHaveCount(0);

  await page.goto("http://localhost:3001");
  await expect(page.locator(".storefront")).toHaveAttribute("aria-busy", "false");
  await page.getByRole("link", { name: "Shop Ball gown", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Ball gown", exact: true })).toBeChecked();
  await expect(page.getByRole("button", { name: "View Margot", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View Alba", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Under $1,500", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Maximum price" })).toHaveValue("150000");
  await expect(page.getByRole("button", { name: "View Margot", exact: true })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search the collection", exact: true }).fill("Junie");
  await expect(page.getByRole("button", { name: "View Junie", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View Alba", exact: true })).toHaveCount(0);
});

test("studio changes are shared by all storefronts", async ({ page, context }, testInfo) => {
  await page.goto("http://localhost:3002/admin");
  await page.getByLabel("Studio password").fill("local-demo");
  await page.getByRole("button", { name: "Enter the studio" }).click();
  await expect(page.getByRole("heading", { name: "Good things are taking shape." })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("studio-desktop.png"), fullPage: true });
  await page.getByRole("button", { name: "Gowns & inventory" }).click();
  await page.getByRole("button", { name: "Edit Alba", exact: true }).click();
  const stock = page.getByLabel("Available inventory");
  const previous = await stock.inputValue();
  await stock.fill("3");
  await page.getByRole("button", { name: "Save gown", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Gown saved");
  const preview = await context.newPage();
  for (const port of [3000, 3001, 3002]) {
    await preview.goto(`http://localhost:${port}`);
    if (port === 3001) await expect(preview.locator(".storefront")).toHaveAttribute("aria-busy", "false");
    await preview.getByRole("button", { name: "View Alba", exact: true }).click();
    await expect(preview.getByText("3 available", { exact: true })).toBeVisible();
  }
  await preview.close();
  await page.getByRole("button", { name: "Edit Alba", exact: true }).click();
  await page.getByLabel("Available inventory").fill(previous);
  await page.getByRole("button", { name: "Save gown", exact: true }).click();
  await page.getByRole("button", { name: /Enquiries/ }).first().click();
  await expect(page.getByRole("heading", { name: "All demo enquiries" })).toBeVisible();
  await expect(page.getByText("BR-", { exact: false }).first()).toBeVisible();
});

test("mobile collection has no horizontal overflow and filters remain usable", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const port of [3000, 3001, 3002]) {
    await page.goto(`http://localhost:${port}`);
    if (port === 3001) await expect(page.locator(".storefront")).toHaveAttribute("aria-busy", "false");
    await page.locator("#collection").scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: /Filters/, exact: false }).first().click();
    await page.getByRole("searchbox", { name: "Search gowns", exact: true }).fill("not-a-gown");
    await expect(page.getByRole("button", { name: "Reset filters", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Reset filters", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`storefront-${port}-mobile.png`), fullPage: true });
  }
});

test("studio creates drafts, publishes, shares settings, and deletes catalog content", async ({ page, context }) => {
  await page.goto("http://localhost:3002/admin");
  await page.getByLabel("Studio password").fill("local-demo");
  await page.getByRole("button", { name: "Enter the studio" }).click();
  await page.getByRole("button", { name: "Gowns & inventory" }).click();
  await page.getByRole("button", { name: "+ Add a gown", exact: true }).click();
  const name = `Browser study ${Date.now()}`;
  await page.getByLabel("Gown name", { exact: true }).fill(name);
  await page.getByLabel("The story", { exact: true }).fill("An original gown created during the isolated browser test.");
  await page.getByRole("button", { name: "Save gown", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Gown saved");
  const preview = await context.newPage();
  await preview.goto("http://localhost:3000");
  await expect(preview.getByRole("button", { name: `View ${name}`, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
  await page.getByLabel("Published on storefronts").check();
  await page.getByRole("button", { name: "Save gown", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await preview.reload();
  await expect(preview.getByRole("button", { name: `View ${name}`, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Collection settings", exact: true }).click();
  const announcement = page.getByLabel("Announcement bar");
  const previous = await announcement.inputValue();
  await announcement.fill("A new chapter from the studio browser test.");
  await page.getByRole("button", { name: "Save collection settings", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Collection settings saved");
  await preview.reload();
  await expect(preview.locator(".announcement")).toContainText("A new chapter from the studio browser test.");
  await announcement.fill(previous);
  await page.getByRole("button", { name: "Save collection settings", exact: true }).click();
  await page.getByRole("button", { name: "Gowns & inventory" }).click();
  await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Delete gown", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Gown removed");
  await preview.reload();
  await expect(preview.getByRole("button", { name: `View ${name}`, exact: true })).toHaveCount(0);
  await preview.close();
});
