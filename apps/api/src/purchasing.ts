import { z } from "zod";
import { eligibleLines, purchasingEmployee, sampleAssociates, sampleContacts, sampleGowns, type PurchaseTarget, type SpecialOrder } from "@bridal-demo/core";

export const purchasingRetailer = "bridal-demo:purchasing";
export const positiveId = z.number().int().positive();
export const sampleOrderSchema = z.strictObject({
  orderDate: z.iso.date(), eventDate: z.iso.date(), contact: z.enum(sampleContacts), associate: z.enum(sampleAssociates),
  percentPaid: z.number().int().min(0).max(100),
  items: z.array(z.strictObject({ gown: z.number().int().min(0).max(sampleGowns.length - 1),
    quantity: z.number().int().min(1).max(10), size: z.enum(["2", "4", "6", "8", "10", "12", "14", "16", "18", "20"]) })).min(1).max(12)
}).refine(input => input.eventDate >= input.orderDate, { message: "Event date must be on or after the order date." });
const text = z.string().nullish();
const number = z.number().nullish();
const date = z.iso.datetime({ offset: true }).nullish();
const orderLine = z.object({
  id: positiveId, inventoryItemId: positiveId, quantity: positiveId, itemVendorId: positiveId,
  vendorName: text, itemColor: text, itemSize: text, purchaseOrderId: positiveId.nullish(),
  purchaseOrderItemId: positiveId.nullish(),
  inventoryItem: z.object({ name: z.string(), departmentName: text, fabric: text, color: text, trim: text, silhouette: text })
});
export const orderSchema = z.object({
  id: positiveId, trxNumber: positiveId, originalTrxNumber: positiveId.nullish(), retailerId: z.string(),
  contactId: positiveId.nullish(), contactName: text, eventContactName: text, employeeName: text,
  createdByUser: text, eventDate: date, orderDate: date, totalAmount: number, balanceDue: number,
  percentPaid: number, lineItems: z.array(orderLine)
});
export const targetSchema = z.object({
  id: positiveId, vendorId: positiveId, purchaseOrderNumber: positiveId, vendorName: text,
  retailerId: z.string(), status: z.string()
});
export const linkedLine = z.object({ id: positiveId, purchaseOrderId: positiveId, purchaseOrderItemId: positiveId });
export type LinkedLine = z.infer<typeof linkedLine>;
export const lineInput = z.strictObject({ id: positiveId });
export const lineInputs = z.array(lineInput).min(1).max(100)
  .refine(values => new Set(values.map(value => value.id)).size === values.length);

export interface PurchasingGateway {
  orders(): Promise<SpecialOrder[]>;
  order(id: number): Promise<SpecialOrder>;
  targets(): Promise<PurchaseTarget[]>;
  create(lineIds: number[]): Promise<LinkedLine[]>;
  associate(lineId: number, target: number, contact: number): Promise<LinkedLine>;
}

export function validateOrder(raw: unknown) {
  const parsed = orderSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const { retailerId, ...order } = parsed.data;
  return { retailerId, order };
}

type RouteResult = { status: number; body: unknown };
export async function purchasingRoute(route: string, method: string | undefined, gateway: PurchasingGateway,
  read: () => Promise<unknown>, hasOrigin: boolean): Promise<RouteResult | undefined> {
  const result = (status: number, body: unknown) => ({ status, body });
  if (method === "GET" && route === "/posTransactions/unissuedSpecialOrders") {
    const orders = await gateway.orders();
    return result(200, { total: orders.length, result: orders });
  }
  const id = /^\/posTransactions\/([1-9]\d*)$/.exec(route);
  if (method === "GET" && id && positiveId.safeParse(Number(id[1])).success) {
    return result(200, await gateway.order(Number(id[1])));
  }
  if (method === "POST" && route === "/purchaseOrders/list") {
    return result(200, { result: await gateway.targets() });
  }
  const create = /^\/purchaseOrders\/createForTrxItems\/([1-9]\d*)\/false$/.exec(route);
  const associate = /^\/purchaseOrders\/([1-9]\d*)\/addTransactionItem\/([1-9]\d*)\/([1-9]\d*)\/false$/.exec(route);
  if (method !== "POST" || (!create && !associate)) return undefined;
  if (!hasOrigin || Number(create?.[1] ?? associate?.[3]) !== purchasingEmployee) {
    return result(403, { error: "Purchasing requires the studio origin and the configured demo employee." });
  }
  const body = await read();
  if (create) {
    const selection = lineInputs.safeParse(body);
    if (!selection.success) return result(400, { error: "Select 1 to 100 distinct order lines." });
    const ids = selection.data.map(line => line.id);
    const lines = (await gateway.orders()).flatMap(eligibleLines).filter(line => ids.includes(line.id));
    if (lines.length !== ids.length) return result(409, { error: "An order line changed. Refresh the worklist." });
    if (new Set(lines.map(line => line.itemVendorId)).size !== 1) return result(400, { error: "Each PO must have one vendor." });
    return result(200, await gateway.create(ids));
  }
  if (!associate) return undefined;
  const selection = lineInput.safeParse(body);
  const targetId = positiveId.safeParse(Number(associate[1]));
  const contactId = positiveId.safeParse(Number(associate[2]));
  if (!selection.success || !targetId.success || !contactId.success) return result(400, { error: "Choose a valid PO and order line." });
  const order = (await gateway.orders()).find(value => eligibleLines(value).some(line => line.id === selection.data.id));
  const line = order && eligibleLines(order).find(value => value.id === selection.data.id);
  if (!line || !order || order.contactId !== contactId.data) return result(409, { error: "The eligible order or contact changed." });
  const target = (await gateway.targets()).find(value => value.id === targetId.data && value.vendorId === line.itemVendorId);
  if (!target) return result(409, { error: "That purchase order is not eligible for this vendor." });
  return result(200, await gateway.associate(line.id, target.id, contactId.data));
}
