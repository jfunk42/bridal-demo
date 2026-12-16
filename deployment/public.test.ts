import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { TestInventory } from "../apps/api/src/test-inventory.ts";
import { InventoryError } from "../apps/api/src/inventory.ts";
import snapshot from "./catalog.ts";
import { createPublicApi } from "./api.ts";
import router from "./router.ts";
import { testDatabase } from "./test-database.ts";
import { testPurchasing } from "../apps/api/src/test-purchasing.ts";
import { purchasingRoutes } from "@bridal-demo/core";

const RATE_LIMIT = { limit: async () => ({ success: true }) };
const password = "hosted-test-credential-never-live";
function environment(t: TestContext) {
  const { DB, close } = testDatabase();
  t.after(close);
  return {
    DB, RATE_LIMIT, LOGIN_RATE_LIMIT: RATE_LIMIT, GEOCODE_RATE_LIMIT: RATE_LIMIT, INVENTORY_API_TOKEN: "test-only",
    ADMIN_PASSWORD_HASH: createHash("sha256").update(password).digest("hex")
  };
}
const origin = { Origin: "https://demo.jfunk42.com" };

test("hosted purchasing and the sample builder require separate opt-ins and same-origin studio auth", async t => {
  const env = environment(t);
  const enabled = { ...env, BRIDAL_HOSTED_PURCHASING: "1" };
  const builder = { ...enabled, BRIDAL_HOSTED_ORDER_BUILDER: "1" };
  const purchasing = testPurchasing();
  const inventory = Object.assign(new TestInventory(snapshot.products), {
    purchasing, addSampleOrder: async (input: Parameters<typeof purchasing.addSample>[0]) => purchasing.addSample(input)
  });
  const api = createPublicApi(() => inventory);
  const request = (path: string, init?: RequestInit) =>
    new Request(`https://demo.jfunk42.com/bridal/api/wp-json/bridal/v1${path}`, init);
  const login = await api.fetch(request("/session", { method: "POST", headers: origin, body: JSON.stringify({ password }) }), enabled);
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { authenticated: true, purchasing: true });
  const headers = { Cookie: login.headers.get("set-cookie")!.split(";")[0] };
  const orders = () => request(purchasingRoutes.unissued, { headers });
  assert.equal((await api.fetch(request(purchasingRoutes.unissued), enabled)).status, 401);
  assert.equal((await api.fetch(orders(), env)).status, 404);
  assert.deepEqual(await (await api.fetch(request("/session", { headers }), env)).json(), { authenticated: true });
  const queue = await api.fetch(orders(), enabled);
  assert.equal(queue.headers.get("cache-control"), "no-store");
  assert.equal((await queue.json()).total, 2);
  assert.equal((await api.fetch(request(purchasingRoutes.order(1), { headers }), enabled)).status, 200);
  const post = (path: string, body: unknown, requestOrigin: string) => request(path, {
    method: "POST", headers: { ...headers, Origin: requestOrigin }, body: JSON.stringify(body)
  });
  const create = purchasingRoutes.create(1);
  assert.equal((await api.fetch(post(create, [{ id: 3 }], "https://elsewhere.test"), enabled)).status, 403);
  assert.equal((await api.fetch(post(create, [{ id: 3 }], origin.Origin), enabled)).status, 200);
  assert.equal((await (await api.fetch(orders(), enabled)).json()).total, 1);
  const sample = {
    contact: "Sample Contact B", associate: "Morgan Reed", orderDate: "2026-01-15", eventDate: "2027-06-20",
    percentPaid: 25, items: [{ gown: 1, quantity: 2, size: "12" }]
  };
  const sampleRequest = () => post(purchasingRoutes.addSample, sample, origin.Origin);
  assert.equal((await api.fetch(sampleRequest(), enabled)).status, 404);
  assert.equal((await api.fetch(request(purchasingRoutes.addSample, { method: "POST", headers: origin, body: JSON.stringify(sample) }), builder)).status, 401);
  assert.deepEqual(await (await api.fetch(request("/session", { headers }), builder)).json(),
    { authenticated: true, purchasing: true, sampleOrders: true });
  assert.equal((await api.fetch(post(purchasingRoutes.addSample, sample, "https://elsewhere.test"), builder)).status, 403);
  assert.equal((await api.fetch(post(purchasingRoutes.addSample, { ...sample, retailerId: "other" }, origin.Origin), builder)).status, 400);
  const added = await api.fetch(sampleRequest(), builder);
  assert.equal(added.status, 201);
  assert.equal((await added.json()).lineItems[0].inventoryItem.name, "Garden Lace");
  assert.equal((await (await api.fetch(orders(), builder)).json()).total, 2);
  assert.equal((await api.fetch(post("/orders", {}, origin.Origin), enabled)).status, 405);
});

test("hosted Google lookup is public, same-origin, validated, no-store and separately rate-limited", async t => {
  const env = environment(t);
  const inputs: string[] = [];
  const api = createPublicApi(() => { throw new Error("Geocoding must not read or write inventory."); }, () => async address => {
    inputs.push(address);
    return { latitude: 34.0901, longitude: -118.4065, formattedAddress: "Beverly Hills, CA 90210, USA" };
  });
  const request = (body: unknown, headers = origin) => new Request("https://example.test/bridal/api/wp-json/bridal/v1/geocode", {
    method: "POST", headers, body: JSON.stringify(body)
  });
  assert.equal((await api.fetch(request({ address: "90210" }, { Origin: "" }), env)).status, 403);
  assert.equal((await api.fetch(request({ address: "" }), env)).status, 400);
  const limited = await api.fetch(request({ address: "90210" }), { ...env, GEOCODE_RATE_LIMIT: { limit: async () => ({ success: false }) } });
  assert.equal(limited.status, 429);
  assert.equal(inputs.length, 0);
  const found = await api.fetch(request({ address: " 90210 " }), env);
  assert.equal(found.status, 200);
  assert.equal(found.headers.get("cache-control"), "no-store");
  assert.equal((await found.json()).formattedAddress, "Beverly Hills, CA 90210, USA");
  assert.deepEqual(inputs, ["90210"]);
  const missingKey = await createPublicApi().fetch(request({ address: "90210" }), env);
  assert.equal(missingKey.status, 503);
  assert.match((await missingKey.json()).error, /not configured/);
});

test("public catalog reads inventory and requires authentication for mutations", async t => {
  const env = environment(t);
  const inventory = new TestInventory(snapshot.products.map(product => ({ ...product, stock: 23 })));
  const api = createPublicApi(() => inventory);
  const response = await api.fetch(new Request("https://example.test/bridal/api/wp-json/bridal/v1/catalog"), env);
  assert.equal(response.status, 200);
  const catalog = await response.json();
  assert.equal(catalog.products.length, 8);
  assert.ok(catalog.products.every((product: { stock: number }) => product.stock === 23));
  const mutation = await api.fetch(new Request("https://example.test/bridal/api/wp-json/bridal/v1/orders", { method: "POST", headers: origin }), env);
  assert.equal(mutation.status, 401);
  const session = await api.fetch(new Request("https://example.test/bridal/api/wp-json/bridal/v1/session"), env);
  assert.deepEqual(await session.json(), { authenticated: false });
});

test("public catalog fails explicitly when live inventory fails or requests are limited", async t => {
  const env = environment(t);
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

test("router preserves framework and admin subpaths and passes only API mutations", async () => {
  const service = { fetch: async (request: Request) => new Response(new URL(request.url).pathname) };
  const env = { REMIX: service, NUXT: service, NEXT: service, CATALOG: service, RATE_LIMIT };
  for (const framework of ["remix", "nuxt", "next"]) {
    const path = `/bridal/${framework}/`;
    const response = await router.fetch(new Request(`https://example.test${path}`), env);
    assert.equal(await response.text(), path);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  }
  assert.equal((await router.fetch(new Request("https://example.test/bridal/next/admin"), env)).status, 200);
  assert.equal((await router.fetch(new Request("https://example.test/bridal/api/orders", { method: "POST" }), env)).status, 200);
  assert.equal((await router.fetch(new Request("https://example.test/bridal/next/admin", { method: "POST" }), env)).status, 405);
  assert.equal((await router.fetch(new Request("https://example.test/inventory_api/"), env)).status, 404);
  const redirect = await router.fetch(new Request("http://example.test/bridal/next/admin/"), env);
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "https://example.test/bridal/next/admin/");
});

test("hosted login rejects the sample password, limits attempts and requires same-origin writes", async t => {
  const env = environment(t);
  const api = createPublicApi(() => new TestInventory(snapshot.products));
  const request = (value: string, headers = origin) => new Request("https://example.test/bridal/api/wp-json/bridal/v1/session", {
    method: "POST", headers, body: JSON.stringify({ password: value })
  });
  assert.equal((await api.fetch(request("local-demo"), env)).status, 401);
  assert.equal((await api.fetch(request(password, { Origin: "https://untrusted.test" }), env)).status, 403);
  assert.equal((await api.fetch(request(password, { Origin: "" }), env)).status, 403);
  assert.equal((await api.fetch(request(password), {
    ...env, LOGIN_RATE_LIMIT: { limit: async () => ({ success: false }) }
  })).status, 429);
});

test("hosted sessions authorize persistent content, protect stock versions and revoke on logout", async t => {
  const env = environment(t);
  const inventory = new TestInventory(snapshot.products);
  const api = createPublicApi(() => inventory);
  const base = "https://example.test/bridal/api/wp-json/bridal/v1";
  const login = await api.fetch(new Request(`${base}/session`, {
    method: "POST", headers: origin, body: JSON.stringify({ password })
  }), env);
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie")!;
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict; Path=\/bridal\/api/);
  const headers = { ...origin, Cookie: cookie.split(";")[0] };
  const settings = { ...snapshot.settings, collectionTitle: "Hosted collection edit" };
  assert.equal((await api.fetch(new Request(`${base}/settings`, {
    method: "PATCH", headers, body: JSON.stringify(settings)
  }), env)).status, 200);
  const catalog = await (await api.fetch(new Request(`${base}/catalog`), env)).json();
  assert.equal(catalog.settings.collectionTitle, settings.collectionTitle);
  const update = await api.fetch(new Request(`${base}/products/p-alba`, {
    method: "PATCH", headers, body: JSON.stringify({ stock: 7, inventoryVersion: 999 })
  }), env);
  assert.equal(update.status, 409);
  const invalid = await api.fetch(new Request(`${base}/settings`, {
    method: "PATCH", headers, body: JSON.stringify({ ...settings, shippingDays: -1 })
  }), env);
  assert.equal(invalid.status, 400);
  const draft = await api.fetch(new Request(`${base}/products/p-alba`, {
    method: "PATCH", headers, body: JSON.stringify({ name: "Hosted draft Alba", published: false })
  }), env);
  assert.equal(draft.status, 200);
  const published = await (await api.fetch(new Request(`${base}/catalog`), env)).json();
  assert.equal(published.products.some((product: { id: string }) => product.id === "p-alba"), false);
  const protectedProducts = await (await api.fetch(new Request(`${base}/products`, { headers }), env)).json();
  assert.ok(protectedProducts.some((product: { name: string }) => product.name === "Hosted draft Alba"));
  assert.equal((await api.fetch(new Request(`${base}/showrooms`), env)).status, 401);
  const showroom = {
    retailerId: "bridal-demo:city", name: "Hosted showroom", address1: "1 Test Lane", address2: "",
    city: "Test City", state: "", zip: "", country: "GB", timeZoneId: "", latitude: 51.5, longitude: 0
  };
  assert.equal((await api.fetch(new Request(`${base}/showrooms`, { method: "POST", headers, body: JSON.stringify(showroom) }), env)).status, 201);
  const descriptors = { description: "Hosted remote description", fabric: "Organza", colors: ["Blush"], trim: "Pearls", retailerId: showroom.retailerId, sample: true, inventoryVersion: 1, published: true };
  const descriptorUpdate = await api.fetch(new Request(`${base}/products/p-alba`, { method: "PATCH", headers, body: JSON.stringify(descriptors) }), env);
  assert.equal(descriptorUpdate.status, 200);
  const liveCatalog = await (await api.fetch(new Request(`${base}/catalog`), env)).json();
  const alba = liveCatalog.products.find((product: { id: string }) => product.id === "p-alba");
  assert.equal(alba.trim, "Pearls");
  assert.equal(alba.fabric, "Organza");
  assert.equal(alba.showroom.longitude, 0);
  assert.equal((await api.fetch(new Request(`${base}/products/p-alba`, { method: "PATCH", headers, body: JSON.stringify(descriptors) }), env)).status, 409);
  assert.equal((await api.fetch(new Request(`${base}/products/p-alba`, { method: "DELETE", headers }), env)).status, 200);
  assert.equal((await inventory.catalog([snapshot.products[0]]))[0].stock, snapshot.products[0].stock);
  const signout = await api.fetch(new Request(`${base}/session`, { method: "DELETE", headers }), env);
  assert.equal(signout.status, 200);
  assert.deepEqual(await (await api.fetch(new Request(`${base}/session`, { headers }), env)).json(), { authenticated: false });
  assert.equal((await api.fetch(new Request(`${base}/products`, { headers }), env)).status, 401);
});
