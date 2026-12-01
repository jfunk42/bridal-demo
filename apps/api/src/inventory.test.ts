import { test } from "node:test";
import assert from "node:assert/strict";
import { seedProducts } from "@bridal-demo/core";
import { InventoryError, RemoteInventory } from "./inventory.ts";

test("remote stock is authoritative and updates carry the expected version", async context => {
  const product = seedProducts[0];
  const item = { id: 21, version: 3, vendorItemName: `bridal-demo:${product.id}`, quantityOnHand: 5 };
  const calls: { url: string; options?: RequestInit }[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, options?: RequestInit) => {
    calls.push({ url, options });
    if (url.includes("/api/companies/")) return Response.json({ total: 0, result: [] });
    const update = options?.method === "PUT";
    return Response.json(update ? { ...item, version: 4, quantityOnHand: 6 } : { total: 1, result: [item] });
  });
  const inventory = new RemoteInventory("https://inventory.example.test/", "test-only-token");
  assert.equal((await inventory.catalog([product]))[0].stock, 5);
  await assert.rejects(inventory.setStock(product, 6, 2), InventoryError);
  const updated = await inventory.setStock(product, 6, 3);
  assert.equal(updated.stock, 6);
  const put = calls.find(call => call.options?.method === "PUT")!;
  assert.deepEqual(JSON.parse(put.options!.body as string), { version: 3, quantityOnHand: 6 });
  assert.ok(put.url.endsWith("/api/items/21"));
});

test("inventory failures never turn into seed stock or automatic create calls", async context => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ error: "unavailable" }, { status: 503 }));
  const inventory = new RemoteInventory("https://inventory.example.test", "test-only-token");
  await assert.rejects(inventory.catalog([seedProducts[0]]), /HTTP 503/);
});

test("pagination uses exact namespace links and rejects missing or duplicate records", async context => {
  const product = seedProducts[0];
  const item = { id: 21, version: 3, vendorItemName: `bridal-demo:${product.id}`, quantityOnHand: 5 };
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("/api/companies/")) return Response.json({ total: 0, result: [] });
    calls.push(url);
    return Response.json({ total: 2, result: url.endsWith("page=1") ? [{ ...item, id: 22, vendorItemName: `${item.vendorItemName}-unrelated` }] : [item] });
  });
  const inventory = new RemoteInventory("https://inventory.example.test", "test-only-token");
  assert.equal((await inventory.catalog([product]))[0].stock, 5);
  assert.equal(calls.length, 2);
  context.mock.method(globalThis, "fetch", async () => Response.json({ total: 0, result: [] }));
  await assert.rejects(inventory.catalog([product]), /not linked/);
  context.mock.method(globalThis, "fetch", async (url: string) => Response.json(url.includes("/api/companies/") ? { total: 0, result: [] } : { total: 2, result: [item, { ...item, id: 22 }] }));
  await assert.rejects(inventory.catalog([product]), /Duplicate inventory/);
});

test("upstream write conflicts are surfaced without retrying an overwrite", async context => {
  let writes = 0;
  const product = seedProducts[0];
  context.mock.method(globalThis, "fetch", async (_url: string, options?: RequestInit) => {
    assert.equal(new Headers(options?.headers).get("token"), "test-only-token");
    if (options?.method === "PUT") {
      writes++;
      return Response.json({}, { status: 409 });
    }
    return Response.json({ total: 1, result: [{ id: 21, version: 3, vendorItemName: `bridal-demo:${product.id}`, quantityOnHand: 5 }] });
  });
  const inventory = new RemoteInventory("https://inventory.example.test", "test-only-token");
  await assert.rejects(inventory.setStock(product, 6, 3), (error: unknown) => error instanceof InventoryError && error.status === 409);
  assert.equal(writes, 1);
});

  test("gown descriptors and physical showroom joins come from inventory, not local content or company IDs", async context => {
    const local = seedProducts[0];
    const item = { id: 21, version: 3, vendorItemName: `bridal-demo:${local.id}`, quantityOnHand: 5,
      description: "Remote botanical gown", fabric: "Organza", trim: "Pearls", color: "Blush, Ivory",
      retailerId: "bridal-demo:city", sample: true, notes: "PRIVATE", cost: 400 };
    context.mock.method(globalThis, "fetch", async (url: string, options?: RequestInit) => {
      if (url.includes("/api/items/")) return Response.json({ total: 1, result: [item] });
      if (url.includes("/api/companies/")) return Response.json({ total: 2, result: [
        { id: 99, retailerId: "bridal-demo:city", name: "City studio", emailAddress: "private@example.test" },
        { id: 100, retailerId: "other-business", name: "Not ours" }
      ] });
      assert.equal(url.includes("/api/locations/"), true);
      assert.deepEqual(JSON.parse(options!.body as string), { companyId: 99 });
      return Response.json({ total: 1, result: [{
        id: 200, version: 7, companyId: 99, name: "Physical showroom", address1: "1 Test Lane",
        city: "Test City", country: "GB", latitude: 51.5, longitude: 0
      }] });
    });
    const remote = new RemoteInventory("https://inventory.example.test", "test-token");
    const gown = (await remote.catalog([local]))[0];
    assert.equal(gown.description, item.description);
    assert.equal(gown.fabric, "Organza");
    assert.equal(gown.trim, "Pearls");
    assert.deepEqual(gown.colors, ["Blush", "Ivory"]);
    assert.equal(gown.showroom?.id, 99);
    assert.equal(gown.showroom?.longitude, 0);
    assert.equal(JSON.stringify(gown).includes("PRIVATE"), false);
    assert.equal(JSON.stringify(gown).includes("private@example.test"), false);
  });

  test("saving gown descriptors uses one optimistic inventory write and cannot overwrite unrelated records", async context => {
    const local = seedProducts[0];
    const item = { id: 21, version: 3, vendorItemName: `bridal-demo:${local.id}`, quantityOnHand: 5 };
    const writes: object[] = [];
    context.mock.method(globalThis, "fetch", async (_url: string, options?: RequestInit) => {
      if (options?.method === "PUT") {
        const body = JSON.parse(options.body as string);
        writes.push(body);
        return Response.json({ ...item, ...body, version: 4 });
      }
      return Response.json({ total: 2, result: [{ ...item, id: 999, vendorItemName: "unrelated" }, item] });
    });
    const remote = new RemoteInventory("https://inventory.example.test", "test-token");
    const updated = await remote.save({ ...local, description: "New story", fabric: "Organza", trim: "Pearls", colors: ["Blush"], stock: 8, sample: true }, 3);
    assert.equal(updated.trim, "Pearls");
    assert.equal(updated.inventoryVersion, 4);
    assert.deepEqual(writes, [{ version: 3, description: "New story", fabric: "Organza", trim: "Pearls", color: "Blush", color2: null, retailerId: null, sample: true, quantityOnHand: 8 }]);
    await assert.rejects(remote.save(local, 2), /Reload the gown/);
    assert.equal(writes.length, 1);
  });

  test("absent inventory descriptors and coordinates never fall back to local content or zero", async context => {
    context.mock.method(globalThis, "fetch", async (url: string) => {
      if (url.includes("/api/items/")) return Response.json({ total: 1, result: [{ id: 21, version: 1, vendorItemName: `bridal-demo:${seedProducts[0].id}`, quantityOnHand: 2 }] });
      return Response.json({ total: 0, result: [] });
    });
    const gown = (await new RemoteInventory("https://inventory.example.test", "test-token").catalog([seedProducts[0]]))[0];
    assert.equal(gown.description, "");
    assert.equal(gown.fabric, "");
    assert.equal(gown.trim, "");
    assert.deepEqual(gown.colors, []);
    assert.equal(gown.showroom, undefined);
    assert.equal(gown.sample, false);
  });
