import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadEnvFile } from "node:process";
import type { Product, Showroom } from "@bridal-demo/core";
import type { ShowroomInput } from "./schemas.ts";
import { z } from "zod";

const PREFIX = "bridal-demo:";
const itemSchema = z.object({
  id: z.number().int().positive(),
  version: z.number().int().positive(),
  vendorItemName: z.string(),
  quantityOnHand: z.number().int().nonnegative(),
  description: z.string().nullable().optional(),
  fabric: z.string().nullable().optional(),
  trim: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  color2: z.string().nullable().optional(),
  retailerId: z.string().nullable().optional(),
  sample: z.boolean().nullable().optional()
});
type InventoryItem = z.infer<typeof itemSchema>;
const companySchema = z.object({
  id: z.number().int().positive(), retailerId: z.string(), name: z.string()
});
const locationSchema = z.object({
  id: z.number().int().positive(), version: z.number().int().positive(),
  companyId: z.number().int().positive(), name: z.string(),
  address1: z.string(), address2: z.string().nullable().optional(),
  city: z.string(), state: z.string().nullable().optional(), zip: z.string().nullable().optional(),
  country: z.string(), timeZoneId: z.string().nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional()
}).refine(value => (value.latitude == null) === (value.longitude == null));

function descriptors(product: Product) {
  return {
    description: product.description, fabric: product.fabric, trim: product.trim ?? "",
    color: product.colors.join(", "), color2: null, retailerId: product.retailerId || null,
    sample: product.sample ?? false
  };
}

function project(product: Product, item: InventoryItem): Product {
  return {
    ...product, stock: item.quantityOnHand, inventoryVersion: item.version,
    description: item.description ?? "", fabric: item.fabric ?? "", trim: item.trim ?? "",
    colors: [...new Set([item.color, item.color2].flatMap(color => color?.split(",").map(value => value.trim()).filter(Boolean) ?? []))],
    retailerId: item.retailerId ?? "", sample: item.sample === true, showroom: undefined
  };
}

export class InventoryError extends Error {
  status: number;
  constructor(message: string, status = 503) { super(message); this.status = status; }
}

export interface InventoryGateway {
  catalog(products: Product[]): Promise<Product[]>;
  create(product: Product): Promise<Product>;
  setStock(product: Product, stock: number, version: number | undefined): Promise<Product>;
  save(product: Product, version: number | undefined): Promise<Product>;
  showrooms(): Promise<Showroom[]>;
  saveShowroom(input: ShowroomInput, id?: number): Promise<Showroom>;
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

  private async collection<T>(resource: string, schema: z.ZodType<T>, filter: object = {}): Promise<T[]> {
    const records: T[] = [];
    for (let page = 1; ; page++) {
      const response = z.object({ total: z.number().int().nonnegative(), result: z.array(schema) })
        .safeParse(await this.request(`/api/${resource}/list?size=500&page=${page}`, "POST", filter));
      if (!response.success) throw new InventoryError(`The inventory service returned invalid ${resource} records.`);
      records.push(...response.data.result);
      if (records.length >= response.data.total) return records;
      if (!response.data.result.length) throw new InventoryError(`Incomplete ${resource} pagination.`);
    }
  }

  async showrooms(): Promise<Showroom[]> {
    const companies = (await this.collection("companies", companySchema)).filter(company => /^bridal-demo:[a-z0-9-]+$/.test(company.retailerId));
    return Promise.all(companies.map(async company => {
      const locations = await this.collection("locations", locationSchema, { companyId: company.id });
      if (locations.length > 1 || locations.some(location => location.companyId !== company.id)) throw new InventoryError("Showroom location links are inconsistent.");
      const location = locations[0];
      return {
        id: company.id, retailerId: company.retailerId, name: location?.name ?? company.name,
        locationId: location?.id, version: location?.version,
        address1: location?.address1 ?? "", address2: location?.address2 ?? "",
        city: location?.city ?? "", state: location?.state ?? "", zip: location?.zip ?? "",
        country: location?.country ?? "", timeZoneId: location?.timeZoneId ?? "",
        latitude: location?.latitude ?? null, longitude: location?.longitude ?? null
      };
    }));
  }

  async saveShowroom(input: ShowroomInput, id?: number): Promise<Showroom> {
    const showrooms = await this.showrooms();
    let current = id === undefined ? showrooms.find(room => room.retailerId === input.retailerId) : showrooms.find(room => room.id === id);
    if (id !== undefined && !current) throw new InventoryError("Demo showroom not found.", 404);
    if (current && current.retailerId !== input.retailerId) throw new InventoryError("Showroom retailer identifiers cannot be changed.", 400);
    if (current?.locationId && (id === undefined || input.locationId !== current.locationId || input.version !== current.version)) {
      throw new InventoryError("The showroom changed. Reload it before saving.", 409);
    }
    if (!current) {
      const company = companySchema.safeParse(await this.request("/api/companies", "POST", { name: input.name, retailerId: input.retailerId }));
      if (!company.success) throw new InventoryError("The inventory service did not confirm the showroom company.");
      current = { ...input, id: company.data.id };
    }
    const address = {
      name: input.name, address1: input.address1, address2: input.address2,
      city: input.city, state: input.state, zip: input.zip, country: input.country,
      timeZoneId: input.timeZoneId, latitude: input.latitude, longitude: input.longitude
    };
    const location = locationSchema.safeParse(await this.request(
      current.locationId ? `/api/locations/${current.locationId}` : "/api/locations",
      current.locationId ? "PUT" : "POST",
      { ...address, companyId: current.id, ...(current.locationId ? { version: input.version } : {}) }
    ));
    if (!location.success) throw new InventoryError("The inventory service did not confirm the location. Reload showrooms before retrying.");
    return { ...input, id: current.id, locationId: location.data.id, version: location.data.version };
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
    const [items, showrooms] = await Promise.all([this.items(), this.showrooms()]);
    return products.map(product => {
      const item = this.match(product, items);
      return { ...project(product, item), showroom: showrooms.find(room => room.retailerId === item.retailerId) };
    });
  }

  async create(product: Product) {
    const items = await this.items();
    if (items.some(item => item.vendorItemName === `${PREFIX}${product.id}`)) return (await this.catalog([product]))[0];
    const showroom = product.retailerId ? (await this.showrooms()).find(room => room.retailerId === product.retailerId) : undefined;
    if (product.retailerId && !showroom) throw new InventoryError("Choose an existing demo showroom.", 400);
    const result = itemSchema.safeParse(await this.request("/api/items", "POST", {
      name: `Bridal Demo / ${product.name}`, vendorItemName: `${PREFIX}${product.id}`,
      ...descriptors(product),
      quantityOnHand: product.stock, reorderPoint: 3, inventoryItem: true, status: "active",
      notes: "Isolated bridal storefront demo inventory. Not live retail inventory."
    }));
    if (!result.success) throw new InventoryError("The inventory service did not confirm the new item.");
    return { ...project(product, result.data), showroom };
  }

  async save(product: Product, version: number | undefined) {
    const current = this.match(product, await this.items());
    if (version === undefined || version !== current.version) throw new InventoryError("Inventory changed or its version is missing. Reload the gown before saving.", 409);
    const showroom = product.retailerId ? (await this.showrooms()).find(room => room.retailerId === product.retailerId) : undefined;
    if (product.retailerId && !showroom) throw new InventoryError("Choose an existing demo showroom.", 400);
    const result = itemSchema.safeParse(await this.request(`/api/items/${current.id}`, "PUT", {
      version, ...descriptors(product), quantityOnHand: product.stock
    }));
    if (!result.success) throw new InventoryError("The inventory service did not confirm the gown update.");
    return { ...project(product, result.data), showroom };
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
