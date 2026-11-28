import { test } from "node:test";
import assert from "node:assert/strict";
import { TestInventory } from "../apps/api/src/test-inventory.ts";
import { InventoryError } from "../apps/api/src/inventory.ts";
import snapshot from "./catalog.ts";
import { createPublicApi } from "./api.ts";
import router from "./router.ts";

const RATE_LIMIT = { limit: async () => ({ success: true }) };
const env = { RATE_LIMIT, INVENTORY_API_TOKEN: "test-only" };

test("public catalog reads inventory and never exposes local mutations", async () => {
  const inventory = new TestInventory(snapshot.products.map(product => ({ ...product, stock: 23 })));
  const api = createPublicApi(() => inventory);
  const response = await api.fetch(new Request("https://example.test/bridal/api/wp-json/bridal/v1/catalog"), env);
  assert.equal(response.status, 200);
  const catalog = await response.json();
  assert.equal(catalog.products.length, 8);
  assert.ok(catalog.products.every((product: { stock: number }) => product.stock === 23));
  const mutation = await api.fetch(new Request("https://example.test/bridal/api/wp-json/bridal/v1/orders", { method: "POST" }), env);
  assert.equal(mutation.status, 405);
  const session = await api.fetch(new Request("https://example.test/bridal/api/wp-json/bridal/v1/session"), env);
  assert.equal(session.status, 404);
});

test("public catalog fails explicitly when live inventory fails or requests are limited", async () => {
  const inventory = new TestInventory(snapshot.products);
  inventory.catalog = async () => { throw new InventoryError("Inventory unavailable"); };
  const api = createPublicApi(() => inventory);
  const request = new Request("https://example.test/bridal/api/wp-json/bridal/v1/catalog");
  const response = await api.fetch(request, env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Inventory unavailable" });
  const limited = await api.fetch(request, { ...env, RATE_LIMIT: { limit: async () => ({ success: false }) } });
  assert.equal(limited.status, 429);
});

test("router preserves framework subpaths and blocks admin and public writes", async () => {
  const service = { fetch: async (request: Request) => new Response(new URL(request.url).pathname) };
  const env = { REMIX: service, NUXT: service, NEXT: service, CATALOG: service, RATE_LIMIT };
  for (const framework of ["remix", "nuxt", "next"]) {
    const path = `/bridal/${framework}/`;
    const response = await router.fetch(new Request(`https://example.test${path}`), env);
    assert.equal(await response.text(), path);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  }
  assert.equal((await router.fetch(new Request("https://example.test/bridal/next/admin"), env)).status, 404);
  assert.equal((await router.fetch(new Request("https://example.test/bridal/api/orders", { method: "POST" }), env)).status, 405);
  assert.equal((await router.fetch(new Request("https://example.test/inventory_api/"), env)).status, 404);
});
