import { eligibleLines, sampleContacts, sampleGowns, type PurchaseTarget, type SampleSpecialOrder, type SpecialOrder, type SpecialOrderLine } from "@bridal-demo/core";
import { InventoryError } from "./inventory.ts";
import type { PurchasingGateway } from "./purchasing.ts";

export function testPurchasing(): PurchasingGateway & { addSample(input: SampleSpecialOrder): SpecialOrder } {
  const satin: SpecialOrderLine = { id: 1, inventoryItemId: 1, quantity: 1, itemVendorId: 1,
    vendorName: "Sample Atelier", inventoryItem: { name: "Satin sample gown", departmentName: "Gowns", fabric: "Satin", color: "Ivory", trim: "Pearls", silhouette: "A-line" } };
  const orders: SpecialOrder[] = [
    { id: 1, trxNumber: 101, originalTrxNumber: 501, contactId: 1, contactName: "Sample Contact A",
      lineItems: [satin, { ...satin, id: 2, inventoryItemId: 2, inventoryItem: { ...satin.inventoryItem, name: "Lace sample gown", fabric: "Lace" } }] },
    { id: 2, trxNumber: 102, contactId: 2, contactName: "Sample Contact B", lineItems: [{ ...satin, id: 3 }] }
  ];
  const vendors = { 1: "Sample Atelier", 2: "Sample Veil Studio" } as const;
  const targets: PurchaseTarget[] = [{ id: 1, vendorId: 1, purchaseOrderNumber: 1001, vendorName: vendors[1] },
    { id: 2, vendorId: 2, purchaseOrderNumber: 1002, vendorName: vendors[2] }];
  let nextPo = 2;
  let nextLine = 0;
  let nextOrder = 2;
  let nextSampleLine = 3;
  function link(ids: number[], target: number) {
    const lines = orders.flatMap(eligibleLines);
    const selection = ids.map(id => lines.find(line => line.id === id));
    if (selection.some(line => !line)) throw new InventoryError("Order line is no longer eligible.", 409);
    return selection.flatMap(line => {
      if (!line) return [];
      const result = { id: line.id, purchaseOrderId: target, purchaseOrderItemId: ++nextLine };
      Object.assign(line, result);
      return [result];
    });
  }
  return {
    addSample(input) {
      const id = ++nextOrder;
      const totalAmount = input.items.reduce((total, item) => total + sampleGowns[item.gown].price * item.quantity, 0);
      const order: SpecialOrder = {
        id, trxNumber: 100 + id, originalTrxNumber: 500 + id, contactId: sampleContacts.indexOf(input.contact) + 1,
        contactName: input.contact, eventContactName: `${input.contact} Event`, employeeName: input.associate,
        orderDate: `${input.orderDate}T00:00:00Z`, eventDate: `${input.eventDate}T00:00:00Z`,
        totalAmount, percentPaid: input.percentPaid, balanceDue: totalAmount * (100 - input.percentPaid) / 100,
        lineItems: input.items.map(item => {
          const gown = sampleGowns[item.gown];
          return { id: ++nextSampleLine, inventoryItemId: 100 + item.gown, quantity: item.quantity,
            itemVendorId: gown.vendor, vendorName: vendors[gown.vendor], itemColor: gown.color,
            itemSize: item.size, inventoryItem: { name: gown.name, fabric: gown.fabric, color: gown.color,
              trim: gown.trim, silhouette: gown.silhouette, departmentName: "Gowns" } };
        })
      };
      orders.push(order);
      return structuredClone(order);
    },
    async orders() { return structuredClone(orders.filter(order => eligibleLines(order).length)); },
    async order(id) {
      const order = orders.find(value => value.id === id);
      if (!order) throw new InventoryError("Order not found.", 404);
      return structuredClone(order);
    },
    async targets() { return structuredClone(targets); },
    async create(ids) {
      const line = orders.flatMap(eligibleLines).find(value => value.id === ids[0]);
      if (!line) throw new InventoryError("Order line is no longer eligible.", 409);
      const links = link(ids, ++nextPo);
      targets.push({ id: nextPo, vendorId: line.itemVendorId, purchaseOrderNumber: 1000 + nextPo, vendorName: line.vendorName ?? "" });
      return links;
    },
    async associate(id, target) { return link([id], target)[0]; }
  };
}
