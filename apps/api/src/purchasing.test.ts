import test from "node:test";
import assert from "node:assert/strict";
import { purchasingRoutes } from "@bridal-demo/core";
import { RemoteInventory } from "./inventory.ts";
import { purchasingRoute } from "./purchasing.ts";
import { testPurchasing } from "./test-purchasing.ts";

test("studio purchasing validates origin, actor, contact and PO compatibility before writing", async () => {
  const gateway = testPurchasing();
  const send = (route: string, body: unknown, origin = true) => purchasingRoute(route, "POST", gateway, async () => body, origin);
  assert.equal((await send(purchasingRoutes.create(1), [{ id: 1 }], false))?.status, 403);
  assert.equal((await send(purchasingRoutes.create(2), [{ id: 1 }]))?.status, 403);
  assert.equal((await send(purchasingRoutes.create(1), [{ id: 1 }, { id: 1 }]))?.status, 400);
  assert.equal((await send(purchasingRoutes.associate(1, 2, 1), { id: 1 }))?.status, 409);
  assert.equal((await send(purchasingRoutes.associate(999, 1, 1), { id: 1 }))?.status, 409);
  assert.equal((await send(purchasingRoutes.associate(1, 1, 1), { id: 1 }))?.status, 200);
  assert.equal((await gateway.orders()).length, 2);
  assert.equal((await send(purchasingRoutes.create(1), [{ id: 1 }]))?.status, 409);
  assert.equal((await send(purchasingRoutes.create(1), [{ id: 2 }]))?.status, 200);
  assert.equal((await gateway.orders()).length, 1);
});

test("remote purchasing rejects partial pages, malformed confirmations and nonlocal configuration", async context => {
  assert.throws(() => new RemoteInventory("https://inventory.example", "test", "local"), /only against local/);
  assert.throws(() => new RemoteInventory("https://inventory.example", "test", "hosted-demo"), /jfunk42 demo inventory/);
  const gateway = new RemoteInventory("http://127.0.0.1:8080/inventory_api", "test", "local").purchasing!;
  context.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("createForTrxItems")) return Response.json([{ id: 9 }]);
    return Response.json({ total: 1, result: [] });
  });
  await assert.rejects(gateway.orders(), /did not return every worklist page/);
  await assert.rejects(gateway.create([9]), /did not confirm all PO links/);
});
