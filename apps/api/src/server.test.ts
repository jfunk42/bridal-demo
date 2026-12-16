import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { API_PATH, purchasingRoutes } from "@bridal-demo/core";
import { createApp } from "./server.ts";
import { InputError, Store } from "./store.ts";
import { TestInventory } from "./test-inventory.ts";
import { GeocodingError } from "./geocoding.ts";

test("public local address lookup validates input, limits usage and surfaces Google errors", async t => {
  const store = new Store(":memory:");
  const inputs: string[] = [];
  const server = createApp(store, new TestInventory(store.products()), "local-demo", async address => {
    inputs.push(address);
    if (address === "missing") throw new InputError("No location found.");
    if (address === "unavailable") throw new GeocodingError("Google is unavailable.");
    return { latitude: 40.3769, longitude: -111.7958, formattedAddress: "American Fork, UT 84003, USA" };
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    store.db.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}${API_PATH}/geocode`;
  const search = (body: unknown, origin = "http://localhost:3000") => fetch(base, {
    method: "POST", headers: { Origin: origin }, body: JSON.stringify(body)
  });
  assert.equal((await search({ address: "84003" }, "https://untrusted.test")).status, 403);
  for (const body of [{ address: "" }, { address: "a".repeat(501) }, { address: 84003 }, { address: "84003", key: "not-allowed" }]) {
    assert.equal((await search(body)).status, 400);
  }
  assert.equal(inputs.length, 0);
  const found = await search({ address: " 84003 " });
  assert.equal(found.status, 200);
  assert.equal(found.headers.get("cache-control"), "no-store");
  assert.equal((await found.json()).formattedAddress, "American Fork, UT 84003, USA");
  assert.equal(inputs[0], "84003");
  assert.equal((await search({ address: "missing" })).status, 400);
  assert.equal((await search({ address: "unavailable" })).status, 503);
  for (let i = 0; i < 7; i++) assert.equal((await search({ address: "84003" })).status, 200);
  assert.equal((await search({ address: "84003" })).status, 429);
  assert.equal(inputs.length, 10);
});

test("enquiries validate availability and variants without reserving inventory", async () => {
  const store = new Store(":memory:");
  try {
    const inventory = new TestInventory(store.products());
    const availability = await inventory.catalog(store.products());
    const product = availability[0];
    const item = { productId: product.id, quantity: product.stock, size: product.sizes[0], color: product.colors[0] };
    assert.throws(() => store.placeOrder([item, { ...item, quantity: 1 }], "remix", availability), InputError);
    assert.equal(store.product(product.id)!.stock, product.stock);
    assert.equal(store.orders().length, 0);
    assert.throws(() => store.placeOrder([{ ...item, size: "invalid" }], "next", availability), InputError);
    const order = store.placeOrder([item], "nuxt", availability);
    assert.equal(order.inventoryReserved, false);
    assert.equal((await inventory.catalog([product]))[0].stock, product.stock);
    store.updateOrder(order.id, "cancelled");
    store.updateOrder(order.id, "cancelled");
    assert.equal(store.product(product.id)!.stock, product.stock);
    assert.throws(() => store.updateOrder(order.id, "confirmed"), InputError);
  } finally { store.db.close(); }
});

test("special-order routes require an admin session and only the studio origin may write", async t => {
  const store = new Store(":memory:");
  const server = createApp(store, new TestInventory(store.products()));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    store.db.close();
  });

  await t.test("sample-order writes require an explicitly enabled test API and valid fixture data", async t => {
    const store = new Store(":memory:");
    const inventory = new TestInventory(store.products());
    const server = createApp(store, inventory, undefined, undefined, inventory.purchasing.addSample);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
      store.db.close();
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}${API_PATH}`;
    const login = await fetch(`${base}/session`, { method: "POST", body: JSON.stringify({ password: "local-demo" }) });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const input = { orderDate: "2026-01-15", eventDate: "2027-01-15", associate: "Morgan Reed", contact: "Sample Contact A",
      percentPaid: 25, items: [{ gown: 1, quantity: 2, size: "12" }] };
    const create = (body: unknown, headers: Record<string, string>) =>
      fetch(`${base}/posTransactions`, { method: "POST", body: JSON.stringify(body), headers });
    assert.equal((await create(input, { Origin: "http://localhost:3002" })).status, 401);
    assert.equal((await create(input, { Cookie: cookie, Origin: "http://localhost:3000" })).status, 403);
    const headers = { Cookie: cookie, Origin: "http://localhost:3002" };
    assert.equal((await create({ ...input, eventDate: "2025-01-01" }, headers)).status, 400);
    const created = await create(input, headers);
    assert.equal(created.status, 201);
    const result = await created.json();
    assert.equal(result.balanceDue, 2850);
    assert.equal(result.lineItems[0].inventoryItem.fabric, "Lace");
    assert.equal((await (await fetch(`${base}${purchasingRoutes.unissued}`, { headers })).json()).total, 3);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}${API_PATH}`;
  assert.equal((await fetch(`${base}${purchasingRoutes.unissued}`)).status, 401);
  const login = await fetch(`${base}/session`, { method: "POST", body: JSON.stringify({ password: "local-demo" }) });
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  const headers = { Cookie: cookie };
  const initial = await fetch(`${base}${purchasingRoutes.unissued}`, { headers });
  assert.equal(initial.headers.get("cache-control"), "no-store");
  assert.equal((await initial.json()).total, 2);
  assert.equal((await fetch(`${base}/posTransactions`, {
    method: "POST", headers: { ...headers, Origin: "http://localhost:3002" }, body: "{}"
  })).status, 404);
  const write = (origin: string) => fetch(`${base}${purchasingRoutes.create(1)}`, {
    method: "POST", headers: { ...headers, Origin: origin }, body: JSON.stringify([{ id: 3 }])
  });
  assert.equal((await write("http://localhost:3000")).status, 403);
  assert.equal((await write("http://localhost:3002")).status, 200);
  const after = await fetch(`${base}${purchasingRoutes.unissued}`, { headers });
  assert.equal((await after.json()).total, 1);
});

test("admin writes require a session, reject untrusted origins, and persist published visibility", async () => {
  const store = new Store(":memory:");
  const server = createApp(store, new TestInventory(store.products(true)));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}${API_PATH}`;
  try {
    const id = store.products()[0].id;
    const options = { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ published: false }) };
    assert.equal((await fetch(`${base}/products/${id}`, options)).status, 401);
    const login = await fetch(`${base}/session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "local-demo" }) });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await fetch(`${base}/products/${id}`, { ...options, headers: { ...options.headers, Cookie: cookie, Origin: "https://example.test" } })).status, 403);
    assert.equal((await fetch(`${base}/products/${id}`, { ...options, headers: { ...options.headers, Cookie: cookie } })).status, 200);
    const catalog = await (await fetch(`${base}/catalog`)).json() as { products: { id: string }[] };
    assert.equal(catalog.products.some(product => product.id === id), false);
    assert.equal((await fetch(`${base}/products/${id}`, { ...options, headers: { ...options.headers, Cookie: cookie }, body: JSON.stringify({ stock: -1 }) })).status, 400);
    assert.equal((await fetch(`${base}/products/${id}`, { ...options, headers: { ...options.headers, Cookie: cookie }, body: JSON.stringify({ stock: 4, inventoryVersion: 999 }) })).status, 409);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    store.db.close();
  }
});

test("studio persists searchable gown data and showroom coordinates in inventory with version conflicts", async () => {
  const store = new Store(":memory:");
  const inventory = new TestInventory(store.products(true));
  const server = createApp(store, inventory);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}${API_PATH}`;
  try {
    assert.equal((await fetch(`${base}/showrooms`)).status, 401);
    const login = await fetch(`${base}/session`, { method: "POST", body: JSON.stringify({ password: "local-demo" }) });
    const headers = { Cookie: login.headers.get("set-cookie")!.split(";")[0], "Content-Type": "application/json" };
    const room = {
      retailerId: "bridal-demo:london", name: "London studio", address1: "1 Test Lane", address2: "",
      city: "London", state: "", zip: "", country: "GB", timeZoneId: "Europe/London",
      latitude: 51.5, longitude: 0
    };
    assert.equal((await fetch(`${base}/showrooms`, { method: "POST", headers, body: JSON.stringify({ ...room, longitude: null }) })).status, 400);
    assert.equal((await fetch(`${base}/showrooms`, { method: "POST", headers, body: JSON.stringify({ ...room, retailerId: "unrelated" }) })).status, 400);
    const created = await fetch(`${base}/showrooms`, { method: "POST", headers, body: JSON.stringify(room) });
    assert.equal(created.status, 201);
    const showroom = await created.json();
    const gown = store.products()[0];
    const change = { description: "Botanical organza gown", fabric: "Silk organza", colors: ["Blush"], trim: "Pearl beading", retailerId: room.retailerId, sample: true, inventoryVersion: 1 };
    const saved = await fetch(`${base}/products/${gown.id}`, { method: "PATCH", headers, body: JSON.stringify(change) });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).inventoryVersion, 2);
    assert.equal((await fetch(`${base}/products/${gown.id}`, { method: "PATCH", headers, body: JSON.stringify(change) })).status, 409);
    store.saveProduct({ ...store.product(gown.id)!, description: "Stale local content", fabric: "Satin", trim: "" });
    const catalog = await (await fetch(`${base}/catalog`)).json();
    const live = catalog.products.find((product: { id: string }) => product.id === gown.id);
    assert.equal(live.description, change.description);
    assert.equal(live.fabric, change.fabric);
    assert.equal(live.trim, change.trim);
    assert.equal(live.showroom.id, showroom.id);
    assert.equal(live.showroom.longitude, 0);
    const { id, ...payload } = showroom;
    const updateRoom = { method: "PATCH", headers, body: JSON.stringify({ ...payload, city: "New city" }) };
    assert.equal((await fetch(`${base}/showrooms/${id}`, updateRoom)).status, 200);
    assert.equal((await fetch(`${base}/showrooms/${id}`, updateRoom)).status, 409);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    store.db.close();
  }
});
