import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { API_PATH } from "@bridal-demo/core";
import { createApp } from "./server.ts";
import { InputError, Store } from "./store.ts";
import { TestInventory } from "./test-inventory.ts";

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
