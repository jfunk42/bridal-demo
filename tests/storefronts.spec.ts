import { expect, test, type Page } from "@playwright/test";

async function failGeolocation(page: Page, code: number | null = 1) {
  await page.evaluate(code => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: code === null ? undefined : {
        getCurrentPosition(_success: unknown, failure: (reason: { code: number }) => void) { failure({ code }); }
      }
    });
  }, code);
}

for (const [label, port] of [["retail", 3000], ["atelier", 3001], ["editorial", 3002]] as const) {
  test(`${label} filters, favorites, product details and demo enquiry work`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://localhost:${port}`);
    if (port === 3001) await expect(page.locator(".storefront")).toHaveAttribute("aria-busy", "false");
    await expect(page.locator(".nearby-panel")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Address or ZIP code", exact: true })).toHaveCount(0);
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

  test(`${label} supports multiple silhouette checkboxes and stacks Near me above Ready to ship`, async ({ page }) => {
    await page.goto(`http://localhost:${port}`);
    if (port === 3001) await expect(page.locator(".storefront")).toHaveAttribute("aria-busy", "false");
    await expect(page.getByRole("radio")).toHaveCount(0);
    await page.getByRole("checkbox", { name: "A-line", exact: true }).check();
    await page.getByRole("checkbox", { name: "Ball gown", exact: true }).check();
    await expect(page.getByRole("button", { name: "View Alba", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "View Margot", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "View Celeste", exact: true })).toHaveCount(0);
    await page.getByRole("checkbox", { name: "A-line", exact: true }).uncheck();
    await expect(page.getByRole("checkbox", { name: "Ball gown", exact: true })).toBeChecked();
    await expect(page.getByRole("button", { name: "View Alba", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Remove Ball gown filter", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Ball gown", exact: true })).not.toBeChecked();
    await expect(page.getByRole("button", { name: "View Celeste", exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: "A-line", exact: true }).check();
    await page.getByRole("checkbox", { name: "Ball gown", exact: true }).check();
    await page.getByRole("button", { name: "Clear all filters", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "A-line", exact: true })).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Ball gown", exact: true })).not.toBeChecked();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      if (width === 390) await page.getByRole("button", { name: /Filters/ }).first().click();
      const near = page.getByRole("checkbox", { name: "Near me", exact: true });
      await expect(near).toBeVisible();
      expect(await near.evaluate(input => input.closest(".nearby-row")?.nextElementSibling?.textContent?.trim())).toBe("Ready to ship only");
      const nearBox = await near.boundingBox();
      const readyBox = await page.getByRole("checkbox", { name: "Ready to ship only", exact: true }).boundingBox();
      expect(nearBox!.y + nearBox!.height).toBeLessThanOrEqual(readyBox!.y);
    }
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
  await expect(page.getByRole("checkbox", { name: "Ball gown", exact: true })).toBeChecked();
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

test("studio smart view filters unissued lines and refreshes the order count after purchasing", async ({ page }) => {
  const studio = "http://localhost:3002/admin";
  await page.goto(`${studio}/smart-view`);
  await expect(page.getByText("Sign in to the", { exact: false })).toBeVisible();
  await page.goto(studio);
  await page.getByLabel("Studio password").fill("local-demo");
  await page.getByRole("button", { name: "Enter the studio" }).click();
  await page.getByRole("link", { name: "Smart View" }).click();
  await expect(page.getByRole("button", { name: /New sales/ })).toBeDisabled();
  await page.getByRole("link", { name: "2 Unissued Special Orders" }).click();
  await page.getByRole("combobox", { name: "View", exact: true }).selectOption("items");
  await page.getByText("Fabric", { exact: true }).click();
  await page.getByRole("searchbox", { name: "Search fabric options" }).fill("sat");
  await page.getByRole("checkbox", { name: "Satin", exact: true }).check();
  await page.getByText("Fabric (1 selected)", { exact: true }).click();
  await expect(page.getByText(/2 of 3 items match · 1 filtered out/)).toBeVisible();
  await page.getByLabel("Select all matching rows").check();
  await expect(page.getByText(/unavailable for multiple orders/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Split Payment" })).toBeDisabled();
  await page.getByLabel("Bulk actions").selectOption("order");
  await expect(page.getByRole("dialog")).toContainText("Incomplete order selection");
  await page.getByRole("button", { name: "Back to selection" }).click();
  await page.getByLabel("Select Satin sample gown for TRX 101").uncheck();
  await page.getByLabel("Bulk actions").selectOption("item");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText(/1 linked to inventory PO/)).toBeVisible();
  await page.getByRole("link", { name: /Smart View/ }).click();
  await expect(page.getByRole("link", { name: "1 Unissued Special Orders" })).toBeVisible();
});

test("test order builder creates a dated order with multiple filterable gowns", async ({ page }) => {
  await page.goto("http://localhost:3002/admin");
  await page.getByLabel("Studio password").fill("local-demo");
  await page.getByRole("button", { name: "Enter the studio" }).click();
  await page.getByRole("link", { name: "Smart View" }).click();
  await page.getByRole("link", { name: "Add test special orders" }).click();
  await page.getByRole("button", { name: "Fill a varied example" }).click();
  await page.getByLabel("Order date", { exact: true }).fill("2026-01-15");
  await page.getByLabel("Event date", { exact: true }).fill("2027-03-20");
  await page.getByRole("combobox", { name: "Associate", exact: true }).selectOption({ label: "Morgan Reed" });
  await page.getByRole("button", { name: "Create test order" }).click();
  await expect(page.getByRole("status")).toContainText(/Created SO #\d+ with 2 line/);
  await page.getByRole("link", { name: "View unissued orders" }).click();
  await page.getByLabel("Associate / User Name").fill("Morgan Reed");
  await page.getByRole("combobox", { name: "View", exact: true }).selectOption("items");
  await page.getByText("Fabric", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Lace", exact: true }).check();
  await page.getByRole("checkbox", { name: "Tulle", exact: true }).check();
  await expect(page.getByText("Garden Lace", { exact: false })).toBeVisible();
  await expect(page.getByText("Cloud Tulle", { exact: false })).toBeVisible();
  await page.getByText("Color", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Blush", exact: true }).check();
  await expect(page.getByText("Garden Lace", { exact: false })).toHaveCount(0);
  await expect(page.getByText("Cloud Tulle", { exact: false })).toBeVisible();
});

test("unissued order and item rows link to the same read-only order preview", async ({ page }) => {
  const studio = "http://localhost:3002/admin";
  await page.goto(studio);
  await page.getByLabel("Studio password").fill("local-demo");
  await page.getByRole("button", { name: "Enter the studio" }).click();
  await page.getByRole("link", { name: "Smart View" }).click();
  await page.getByRole("link", { name: /Unissued Special Orders/ }).click();
  await page.getByRole("link", { name: "Edit order 101", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Special order SO #101" })).toBeVisible();
  await expect(page.getByText("Sample Contact A", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Lace sample gown" })).toBeVisible();
  for (const button of await page.getByRole("main").getByRole("button").all()) await expect(button).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await page.getByRole("link", { name: /Unissued Special Orders/ }).click();
  await page.getByRole("combobox", { name: "View", exact: true }).selectOption("items");
  await page.getByRole("link", { name: "Edit Lace sample gown order 101", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Special order SO #101" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Satin sample gown" })).toBeVisible();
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

test("studio gown descriptors and showroom assignments power search and nearby discovery in every storefront", async ({ page, context }) => {
  const lookups: string[] = [];
  await context.route("**/wp-json/bridal/v1/geocode", async route => {
    const { address } = route.request().postDataJSON() as { address: string };
    lookups.push(address);
    await route.fulfill({ json: address === "90210"
      ? { latitude: 34.0901, longitude: -118.4065, formattedAddress: "Beverly Hills, CA 90210, USA" }
      : { latitude: 51.5, longitude: 0, formattedAddress: "1 Test Lane, Test City, GB" }
    });
  });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 51.5, longitude: 0 });
  await page.goto("http://localhost:3002/admin");
  await page.getByLabel("Studio password").fill("local-demo");
  await page.getByRole("button", { name: "Enter the studio" }).click();
  await page.getByRole("button", { name: "Showrooms", exact: true }).click();
  await page.getByRole("button", { name: "+ Add showroom", exact: true }).click();
  const suffix = Date.now();
  const showroom = `Discovery studio ${suffix}`;
  await page.getByLabel("Showroom name", { exact: true }).fill(showroom);
  await page.getByLabel("Retailer ID").fill(`bridal-demo:discovery-${suffix}`);
  await page.getByLabel("Address line 1", { exact: true }).fill("1 Test Lane");
  await page.getByLabel("City", { exact: true }).fill("Test City");
  await page.getByLabel("Country", { exact: true }).fill("GB");
  await expect(page.getByRole("spinbutton", { name: /latitude|longitude/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Find location with Google", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Location found: 1 Test Lane, Test City, GB");
  await page.getByLabel("City", { exact: true }).fill("Updated City");
  await expect(page.getByText("Location found:", { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: "Save showroom", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Showroom saved");
  expect(lookups).toEqual(["1 Test Lane, Test City, GB", "1 Test Lane, Updated City, GB"]);
  await page.getByRole("button", { name: "Gowns & inventory", exact: true }).click();
  await page.getByRole("button", { name: "+ Add a gown", exact: true }).click();
  const name = `Nearby study ${suffix}`;
  await page.getByLabel("Gown name", { exact: true }).fill(name);
  await page.getByLabel("The story", { exact: true }).fill("Moonlit botanical draping for a modern ceremony.");
  await page.getByLabel("Fabric", { exact: true }).fill("Silk organza");
  await page.getByLabel("Trim").fill("Crystalseed embroidery");
  await page.getByLabel("Colors, separated by commas", { exact: true }).fill("Moonstone");
  await page.getByLabel("Retailer / showroom").selectOption(`bridal-demo:discovery-${suffix}`);
  await page.getByLabel("Published on storefronts").check();
  await page.getByLabel("Quick-ship eligible").uncheck();
  await page.getByLabel("Try-on sample", { exact: true }).check();
  await page.getByRole("button", { name: "Save gown", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Gown saved");
  const preview = await context.newPage();
  for (const port of [3000, 3001, 3002]) {
    await preview.goto(`http://localhost:${port}`);
    if (port === 3001) await expect(preview.locator(".storefront")).toHaveAttribute("aria-busy", "false");
    await preview.getByRole("checkbox", { name: "Near me", exact: true }).check();
    await expect(preview.getByRole("status")).toContainText("Nearest samples within");
    await expect(preview.getByRole("textbox", { name: "Address or ZIP code", exact: true })).toHaveCount(0);
    await expect(preview.getByRole("checkbox", { name: "Ready to ship only", exact: true })).not.toBeChecked();
    for (const term of ["Moonlit", "organza", "Moonstone", "Crystalseed"]) {
      await preview.getByRole("searchbox", { name: "Search gowns", exact: true }).fill(term);
      await expect(preview.getByRole("button", { name: `View ${name}`, exact: true })).toBeVisible();
    }
    const card = preview.locator(".product-card").filter({ has: preview.getByRole("button", { name: `View ${name}`, exact: true }) });
    await expect(card).toContainText(showroom);
    await expect(card).toContainText("0.0 km away");
    await preview.getByRole("button", { name: `View ${name}`, exact: true }).click();
    await expect(preview.getByRole("dialog")).toContainText("Crystalseed embroidery");
    await expect(preview.getByRole("dialog")).toContainText("Moonstone");
    await preview.getByRole("button", { name: "Close dialog", exact: true }).first().click();
    await expect(preview.getByRole("spinbutton", { name: /latitude|longitude/i })).toHaveCount(0);
    await preview.getByRole("checkbox", { name: "Near me", exact: true }).uncheck();
    await failGeolocation(preview);
    await preview.getByRole("checkbox", { name: "Near me", exact: true }).check();
    await expect(preview.getByRole("alert").filter({ hasText: "Location permission denied" })).toBeVisible();
    await preview.getByRole("textbox", { name: "Address or ZIP code", exact: true }).fill("90210");
    await preview.getByRole("button", { name: "Search nearby", exact: true }).click();
    await expect(preview.getByRole("status")).toContainText("Beverly Hills, CA 90210");
    await expect(preview.getByRole("button", { name: `View ${name}`, exact: true })).toHaveCount(0);
    await expect(preview.getByRole("checkbox", { name: "Near me", exact: true })).toBeChecked();
    await preview.getByRole("checkbox", { name: "Near me", exact: true }).uncheck();
    await expect(preview.getByRole("button", { name: `View ${name}`, exact: true })).toBeVisible();
    await preview.getByRole("checkbox", { name: "Near me", exact: true }).check();
    await preview.getByRole("button", { name: "Search nearby", exact: true }).click();
    await expect(preview.getByRole("status")).toContainText("Beverly Hills, CA 90210");
    await expect(preview.getByRole("button", { name: `View ${name}`, exact: true })).toHaveCount(0);
    await preview.getByRole("button", { name: "Clear nearby", exact: true }).first().click();
    await expect(preview.getByRole("checkbox", { name: "Near me", exact: true })).not.toBeChecked();
  }
  await preview.close();
  await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Delete gown", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Gown removed");
});

test("inline address fallback handles failed location, lookup errors and cancellation on every storefront", async ({ page }) => {
  for (const port of [3000, 3001, 3002]) {
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.goto(`http://localhost:${port}`);
    if (port === 3001) await expect(page.locator(".storefront")).toHaveAttribute("aria-busy", "false");
    await expect(page.locator(".nearby-panel")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Address or ZIP code", exact: true })).toHaveCount(0);
    await failGeolocation(page, port === 3001 ? null : port === 3002 ? 2 : 1);
    await page.getByRole("checkbox", { name: "Near me", exact: true }).check();
    await expect(page.getByRole("textbox", { name: "Address or ZIP code", exact: true })).toBeVisible();
    for (const width of [1280, 1000, 390]) {
      await page.setViewportSize({ width, height: 844 });
      if (width === 390) await page.getByRole("button", { name: /Filters/ }).first().click();
      const near = await page.getByRole("checkbox", { name: "Near me", exact: true }).boundingBox();
      const input = await page.getByRole("textbox", { name: "Address or ZIP code", exact: true }).boundingBox();
      expect(input!.x).toBeGreaterThan(near!.x + near!.width);
      expect(input!.y).toBeLessThanOrEqual(near!.y);
      expect(input!.y + input!.height).toBeGreaterThanOrEqual(near!.y + near!.height);
      expect(input!.width).toBeGreaterThan(20);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.route("**/wp-json/bridal/v1/geocode", route => route.fulfill({ status: 400, json: { error: "No location found. Enter a complete address or ZIP code." } }));
    await page.getByRole("textbox", { name: "Address or ZIP code", exact: true }).fill("Unknown address");
    await page.getByRole("button", { name: "Search nearby", exact: true }).click();
    await expect(page.locator(".nearby-options").getByRole("alert")).toContainText("No location found");
    await expect(page.getByRole("checkbox", { name: "Near me", exact: true })).toBeChecked();
    await page.unroute("**/wp-json/bridal/v1/geocode");
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    let started!: () => void;
    const received = new Promise<void>(resolve => { started = resolve; });
    let completed!: () => void;
    const done = new Promise<void>(resolve => { completed = resolve; });
    await page.route("**/wp-json/bridal/v1/geocode", async route => {
      started(); await pending;
      await route.fulfill({ json: { latitude: 40.3769, longitude: -111.7958, formattedAddress: "American Fork, UT 84003, USA" } });
      completed();
    });
    await page.getByRole("textbox", { name: "Address or ZIP code", exact: true }).fill("84003");
    await page.getByRole("button", { name: "Search nearby", exact: true }).click();
    await received;
    await expect(page.getByRole("checkbox", { name: "Near me", exact: true })).toBeChecked();
    await page.getByRole("checkbox", { name: "Near me", exact: true }).uncheck();
    release(); await done;
    await expect(page.locator(".nearby-status")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Address or ZIP code", exact: true })).toHaveCount(0);
    await page.unroute("**/wp-json/bridal/v1/geocode");
  }
});
