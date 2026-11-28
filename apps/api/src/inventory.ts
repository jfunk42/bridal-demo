import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadEnvFile } from "node:process";
import type { Product } from "@bridal-demo/core";
import { z } from "zod";

const PREFIX = "bridal-demo:";
const itemSchema = z.object({
  id: z.number().int().positive(),
  version: z.number().int().positive(),
  vendorItemName: z.string(),
  quantityOnHand: z.number().int().nonnegative()
});
type InventoryItem = z.infer<typeof itemSchema>;

export class InventoryError extends Error {
  status: number;
  constructor(message: string, status = 503) { super(message); this.status = status; }
}

export interface InventoryGateway {
  catalog(products: Product[]): Promise<Product[]>;
  create(product: Product): Promise<Product>;
  setStock(product: Product, stock: number, version: number | undefined): Promise<Product>;
}

export class RemoteInventory implements InventoryGateway {
  private base: string;
  private token: string;
  constructor(base: string, token: string) {
    const url = new URL(base);
    if (url.protocol !== "https:" && url.hostname !== "127.0.0.1") throw new Error("Inventory API must use HTTPS.");
    if (!token) throw new Error("INVENTORY_API_TOKEN is required; configure the external inventory credential file.");
    this.base = base.replace(/\/+$/, "");
    this.token = token;
  }

  private async request(path: string, method: string, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method, headers: { token: this.token, "Content-Type": "application/json", "User-Agent": "BridalDemo/0.1" },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000)
      });
    } catch { throw new InventoryError("The inventory service is unreachable. No local stock fallback is used."); }
    if (!response.ok) {
      if (response.status === 409) throw new InventoryError("Inventory changed in another session. Reload the gown before saving.", 409);
      if (response.status === 401 || response.status === 403) throw new InventoryError("The inventory service rejected its server-side credentials.");
      throw new InventoryError(`The inventory service returned HTTP ${response.status}.`);
    }
    try { return await response.json(); }
    catch { throw new InventoryError("The inventory service returned an invalid response."); }
  }

  private async items(): Promise<InventoryItem[]> {
    const result: InventoryItem[] = [];
    for (let page = 1; ; page++) {
      const response = z.object({
        total: z.number().int().nonnegative(), result: z.array(itemSchema)
      }).safeParse(await this.request(`/api/items/list?size=500&page=${page}`, "POST", { vendorItemName: PREFIX }));
      if (!response.success) throw new InventoryError("Inventory records do not match the expected stock schema.");
      result.push(...response.data.result);
      if (result.length >= response.data.total) break;
      if (!response.data.result.length) throw new InventoryError("Inventory pagination stopped before all records were returned.");
    }
    return result;
  }

  private match(product: Product, items: InventoryItem[]) {
    const matches = items.filter(item => item.vendorItemName === `${PREFIX}${product.id}`);
    if (matches.length !== 1) throw new InventoryError(matches.length
      ? `Duplicate inventory records exist for ${product.name}; resolve them before editing stock.`
      : `Inventory is not linked for ${product.name}. Run npm run inventory:seed.`);
    return matches[0];
  }

  async catalog(products: Product[]) {
    if (!products.length) return [];
    const items = await this.items();
    return products.map(product => {
      const item = this.match(product, items);
      return { ...product, stock: item.quantityOnHand, inventoryVersion: item.version };
    });
  }

  async create(product: Product) {
    const items = await this.items();
    if (items.some(item => item.vendorItemName === `${PREFIX}${product.id}`)) return (await this.catalog([product]))[0];
    const result = itemSchema.safeParse(await this.request("/api/items", "POST", {
      name: `Bridal Demo / ${product.name}`, vendorItemName: `${PREFIX}${product.id}`,
      quantityOnHand: product.stock, reorderPoint: 3, inventoryItem: true, status: "active",
      notes: "Isolated bridal storefront demo inventory. Not live retail inventory."
    }));
    if (!result.success) throw new InventoryError("The inventory service did not confirm the new item.");
    return { ...product, stock: result.data.quantityOnHand, inventoryVersion: result.data.version };
  }

  async setStock(product: Product, stock: number, version: number | undefined) {
    const current = this.match(product, await this.items());
    if (version === undefined || version !== current.version) throw new InventoryError("Inventory changed or its version is missing. Reload the gown before saving.", 409);
    if (stock === current.quantityOnHand) return { ...product, stock, inventoryVersion: current.version };
    const result = itemSchema.safeParse(await this.request(`/api/items/${current.id}`, "PUT", { version, quantityOnHand: stock }));
    if (!result.success) throw new InventoryError("The inventory service did not confirm the stock update.");
    return { ...product, stock: result.data.quantityOnHand, inventoryVersion: result.data.version };
  }
}

export function configuredInventory() {
  const file = process.env.INVENTORY_ENV_FILE || join(homedir(), ".config/cloudflare/inventory-api.env");
  if (existsSync(file)) loadEnvFile(file);
  return new RemoteInventory(process.env.INVENTORY_API_BASE || "https://demo.jfunk42.com/inventory_api/", process.env.INVENTORY_API_TOKEN || "");
}
