export const purchasingRoutes = {
  addSample: "/posTransactions",
  unissued: "/posTransactions/unissuedSpecialOrders",
  order: (id: number) => `/posTransactions/${id}`,
  targets: "/purchaseOrders/list",
  create: (employee: number) => `/purchaseOrders/createForTrxItems/${employee}/false`,
  associate: (id: number, contact: number, employee: number) => `/purchaseOrders/${id}/addTransactionItem/${contact}/${employee}/false`
};
export const purchasingEmployee = 1;

export interface SpecialOrderLine {
  id: number;
  inventoryItemId: number;
  quantity: number;
  itemVendorId: number;
  vendorName?: string | null;
  itemColor?: string | null;
  itemSize?: string | null;
  purchaseOrderId?: number | null;
  purchaseOrderItemId?: number | null;
  inventoryItem: {
    name: string;
    departmentName?: string | null;
    fabric?: string | null;
    color?: string | null;
    trim?: string | null;
    silhouette?: string | null;
  };
}

export interface SpecialOrder {
  id: number;
  trxNumber: number;
  originalTrxNumber?: number | null;
  contactId?: number | null;
  contactName?: string | null;
  eventContactName?: string | null;
  employeeName?: string | null;
  createdByUser?: string | null;
  eventDate?: string | null;
  orderDate?: string | null;
  totalAmount?: number | null;
  balanceDue?: number | null;
  percentPaid?: number | null;
  lineItems: SpecialOrderLine[];
}

export interface PurchaseTarget {
  id: number;
  vendorId: number;
  purchaseOrderNumber: number;
  vendorName?: string | null;
}

export type PurchaseGroup = { orderId: number; vendorId: number; lineIds: number[] };
export type PurchasingAction = "order" | "item" | "associate";
export const gownAttributes = ["fabric", "color", "trim", "silhouette"] as const;
export type GownAttribute = typeof gownAttributes[number];
export type PurchasingFilters = Record<"after" | "before" | "orderedAfter" | "orderedBefore" | "department" | "vendor" |
  "eventContact" | "orderNumber" | "trx" | "contact" | "itemName" | "associate", string> &
  Record<GownAttribute, string[]>;

export function gownAttributeValues(line: SpecialOrderLine, key: GownAttribute) {
  const values = key === "color" ? [line.itemColor, line.inventoryItem.color] : [line.inventoryItem[key]];
  return values.flatMap(value => value?.split(",").map(label => label.trim()).filter(Boolean) ?? []);
}

export const eligibleLines = (order: SpecialOrder) => order.lineItems.filter(line =>
  !line.purchaseOrderId && !line.purchaseOrderItemId);

export function matchingOrders(orders: SpecialOrder[], filters: PurchasingFilters): SpecialOrder[] {
  const matches = (value: string | number | null | undefined, query: string) =>
    !query.trim() || String(value ?? "").toLowerCase().includes(query.trim().toLowerCase());
  return orders.flatMap(order => {
    const date = order.eventDate?.slice(0, 10);
    const ordered = order.orderDate?.slice(0, 10);
    if ((filters.after && (!date || date < filters.after)) || (filters.before && (!date || date > filters.before)) ||
        (filters.orderedAfter && (!ordered || ordered < filters.orderedAfter)) ||
        (filters.orderedBefore && (!ordered || ordered > filters.orderedBefore)) ||
        !matches(order.originalTrxNumber ?? order.trxNumber, filters.orderNumber) ||
        !matches(order.trxNumber, filters.trx) || !matches(order.contactName, filters.contact) ||
        !matches(order.eventContactName, filters.eventContact) ||
        !matches(`${order.employeeName ?? ""} ${order.createdByUser ?? ""}`, filters.associate)) return [];
    const lineItems = eligibleLines(order).filter(line =>
      (!filters.department || line.inventoryItem.departmentName === filters.department) &&
      (!filters.vendor || String(line.itemVendorId) === filters.vendor) &&
      matches(line.inventoryItem.name, filters.itemName) &&
      gownAttributes.every(key => !filters[key].length || gownAttributeValues(line, key)
        .some(value => filters[key].some(selected => selected.toLowerCase() === value.toLowerCase()))));
    return lineItems.length ? [{ ...order, lineItems }] : [];
  });
}

export function purchaseGroups(orders: SpecialOrder[], selected: ReadonlySet<number>, action: PurchasingAction) {
  const incomplete: number[] = [];
  const groups: PurchaseGroup[] = [];
  for (const order of orders) {
    const eligible = eligibleLines(order);
    const lines = eligible.filter(line => selected.has(line.id));
    if (!lines.length) continue;
    if (action === "order" && lines.length !== eligible.length) {
      incomplete.push(order.trxNumber);
      continue;
    }
    const vendors = new Map<number, PurchaseGroup>();
    for (const line of lines) {
      const group = vendors.get(line.itemVendorId);
      if (action === "order" && group) group.lineIds.push(line.id);
      else {
        const next = { orderId: order.id, vendorId: line.itemVendorId, lineIds: [line.id] };
        groups.push(next);
        vendors.set(line.itemVendorId, next);
      }
    }
  }
  return { groups, incomplete };
}
