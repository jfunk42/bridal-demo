import type { Product, Showroom } from "@bridal-demo/core";
import type { ShowroomInput } from "./schemas.ts";
import { InventoryError, type InventoryGateway } from "./inventory.ts";
import { testPurchasing } from "./test-purchasing.ts";

export class TestInventory implements InventoryGateway {
  purchasing = testPurchasing();
  private stock = new Map<string, { quantity: number; version: number }>();
  private details = new Map<string, Product>();
  private rooms: Showroom[] = [];
  constructor(products: Product[]) {
    for (const product of products) {
      this.stock.set(product.id, { quantity: product.stock, version: 1 });
      this.details.set(product.id, { ...product, trim: product.trim ?? "", sample: product.sample ?? false });
    }
  }
  async catalog(products: Product[]) {
    return products.map(product => {
      const item = this.stock.get(product.id);
      if (!item) throw new InventoryError("Test inventory record is missing.");
      const details = this.details.get(product.id)!;
      return { ...product, description: details.description, fabric: details.fabric, trim: details.trim,
        colors: details.colors, retailerId: details.retailerId, sample: details.sample,
        showroom: this.rooms.find(room => room.retailerId === details.retailerId),
        stock: item.quantity, inventoryVersion: item.version };
    });
  }
  async create(product: Product) {
    this.stock.set(product.id, { quantity: product.stock, version: 1 });
    this.details.set(product.id, { ...product, sample: product.sample ?? false });
    return (await this.catalog([product]))[0];
  }
  async setStock(product: Product, stock: number, version: number | undefined) {
    const current = this.stock.get(product.id);
    if (!current || current.version !== version) throw new InventoryError("Stale test inventory version.", 409);
    this.stock.set(product.id, { quantity: stock, version: current.version + 1 });
    return (await this.catalog([product]))[0];
  }
  async save(product: Product, version: number | undefined) {
    if (product.retailerId && !this.rooms.some(room => room.retailerId === product.retailerId)) throw new InventoryError("Choose an existing demo showroom.", 400);
    await this.setStock(product, product.stock, version);
    this.details.set(product.id, { ...product, sample: product.sample ?? false });
    return (await this.catalog([product]))[0];
  }
  async showrooms() { return structuredClone(this.rooms); }
  async saveShowroom(input: ShowroomInput, id?: number) {
    const current = this.rooms.find(room => room.id === id);
    if (id !== undefined && !current) throw new InventoryError("Demo showroom not found.", 404);
    if (current && (input.version !== current.version || input.locationId !== current.locationId)) throw new InventoryError("The showroom changed. Reload it before saving.", 409);
    if (current && current.retailerId !== input.retailerId) throw new InventoryError("Showroom retailer identifiers cannot be changed.", 400);
    if (!current && this.rooms.some(room => room.retailerId === input.retailerId)) throw new InventoryError("Showroom already exists.", 409);
    const room = { ...input, id: id ?? this.rooms.length + 1, locationId: current?.locationId ?? this.rooms.length + 1, version: (current?.version ?? 0) + 1 };
    this.rooms = [...this.rooms.filter(room => room.id !== id), room];
    return structuredClone(room);
  }
}
