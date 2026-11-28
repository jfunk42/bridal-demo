import type { Product } from "@bridal-demo/core";
import { InventoryError, type InventoryGateway } from "./inventory.ts";

export class TestInventory implements InventoryGateway {
  private stock = new Map<string, { quantity: number; version: number }>();
  constructor(products: Product[]) {
    for (const product of products) this.stock.set(product.id, { quantity: product.stock, version: 1 });
  }
  async catalog(products: Product[]) {
    return products.map(product => {
      const item = this.stock.get(product.id);
      if (!item) throw new InventoryError("Test inventory record is missing.");
      return { ...product, stock: item.quantity, inventoryVersion: item.version };
    });
  }
  async create(product: Product) {
    this.stock.set(product.id, { quantity: product.stock, version: 1 });
    return (await this.catalog([product]))[0];
  }
  async setStock(product: Product, stock: number, version: number | undefined) {
    const current = this.stock.get(product.id);
    if (!current || current.version !== version) throw new InventoryError("Stale test inventory version.", 409);
    this.stock.set(product.id, { quantity: stock, version: current.version + 1 });
    return (await this.catalog([product]))[0];
  }
}
