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
    calls.push(url);
    return Response.json({ total: 2, result: url.endsWith("page=1") ? [{ ...item, id: 22, vendorItemName: `${item.vendorItemName}-unrelated` }] : [item] });
  });
  const inventory = new RemoteInventory("https://inventory.example.test", "test-only-token");
  assert.equal((await inventory.catalog([product]))[0].stock, 5);
  assert.equal(calls.length, 2);
  context.mock.method(globalThis, "fetch", async () => Response.json({ total: 0, result: [] }));
  await assert.rejects(inventory.catalog([product]), /not linked/);
  context.mock.method(globalThis, "fetch", async () => Response.json({ total: 2, result: [item, { ...item, id: 22 }] }));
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
