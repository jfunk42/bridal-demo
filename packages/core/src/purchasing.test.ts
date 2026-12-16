import test from "node:test";
import assert from "node:assert/strict";
import { matchingOrders, purchaseGroups, type PurchasingFilters, type SpecialOrder } from "./purchasing.ts";

const filters: PurchasingFilters = {
  after: "", before: "", orderedAfter: "", orderedBefore: "", department: "", vendor: "", eventContact: "", orderNumber: "", trx: "",
  contact: "", itemName: "", associate: "", fabric: [], color: [], trim: [], silhouette: []
};
const gown = { id: 11, inventoryItemId: 1, itemVendorId: 7, quantity: 1,
  inventoryItem: { name: "Gown", departmentName: "Gowns", fabric: "Satin" } };
const order: SpecialOrder = {
  id: 1, trxNumber: 101, originalTrxNumber: 501, eventDate: "2027-06-20T00:00:00Z", employeeName: "Demo Associate",
  lineItems: [gown, { ...gown, id: 12 }, { ...gown, id: 13, itemVendorId: 8 },
    { ...gown, id: 14, purchaseOrderItemId: 9 }]
};

test("purchasing filters keep partially issued orders but never select linked or nonmatching lines", () => {
  const result = matchingOrders([order], { ...filters, orderNumber: "501", associate: "associate",
    after: "2027-06-20", before: "2027-06-20", department: "Gowns", vendor: "7", fabric: ["Satin"] });
  assert.deepEqual(result[0].lineItems.map(line => line.id), [11, 12]);
  assert.deepEqual(matchingOrders([order], { ...filters, trx: "501" }), []);
  assert.deepEqual(matchingOrders([order], { ...filters, before: "2027-06-19" }), []);
});

test("multiple values are ORed per attribute and independent attributes must match the same line", () => {
  const sample = { ...order, orderDate: "2026-01-15T00:00:00Z", lineItems: [
    { ...gown, itemColor: "Ivory" },
    { ...gown, id: 12, inventoryItem: { ...gown.inventoryItem, fabric: "Lace", color: "Ivory, Blush" } },
    { ...gown, id: 13, itemColor: "Champagne" }
  ] };
  const combined = { ...filters, fabric: ["Satin", "Lace"], color: ["Ivory"], orderedAfter: "2026-01-15" };
  assert.deepEqual(matchingOrders([sample], combined)[0].lineItems.map(line => line.id), [11, 12]);
  assert.deepEqual(matchingOrders([sample], { ...combined, color: ["Blush"] })[0].lineItems.map(line => line.id), [12]);
  assert.deepEqual(matchingOrders([sample], { ...combined, orderedAfter: "2026-01-16" }), []);
});

test("per-order actions reject hidden eligible lines and split complete selections by vendor", () => {
  assert.deepEqual(purchaseGroups([order], new Set([11, 12]), "order"), { groups: [], incomplete: [101] });
  assert.deepEqual(purchaseGroups([order], new Set([11, 12, 13]), "order").groups.map(group => group.lineIds), [[11, 12], [13]]);
  assert.deepEqual(purchaseGroups([order], new Set([11, 12, 13]), "item").groups.map(group => group.lineIds), [[11], [12], [13]]);
});
