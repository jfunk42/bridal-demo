import type { Order, Product, Settings } from "@bridal-demo/core";
import { InputError } from "../apps/api/src/schemas.ts";

export interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface Database {
  prepare(sql: string): Statement;
}

export class HostedStore {
  private db: Database;
  constructor(db: Database) { this.db = db; }

  async products(includeDrafts = false): Promise<Product[]> {
    const { results } = await this.db.prepare("SELECT payload FROM products ORDER BY rowid").all<{ payload: string }>();
    return results.map(row => JSON.parse(row.payload) as Product).filter(product => includeDrafts || product.published);
  }
  async product(id: string): Promise<Product | undefined> {
    const row = await this.db.prepare("SELECT payload FROM products WHERE id=?").bind(id).first<{ payload: string }>();
    return row ? JSON.parse(row.payload) as Product : undefined;
  }
  async saveProduct(product: Product) {
    await this.db.prepare("INSERT INTO products (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload")
      .bind(product.id, JSON.stringify(product)).run();
    return product;
  }
  async deleteProduct(id: string) {
    const result = await this.db.prepare("DELETE FROM products WHERE id=?").bind(id).run();
    return result.meta.changes > 0;
  }
  async settings(): Promise<Settings> {
    const row = await this.db.prepare("SELECT payload FROM settings WHERE id=1").first<{ payload: string }>();
    if (!row) throw new Error("Hosted catalog settings are missing. Initialize the D1 database.");
    return JSON.parse(row.payload) as Settings;
  }
  async saveSettings(settings: Settings) {
    await this.db.prepare("UPDATE settings SET payload=? WHERE id=1").bind(JSON.stringify(settings)).run();
    return settings;
  }
  async orders(): Promise<Order[]> {
    const { results } = await this.db.prepare("SELECT payload FROM orders ORDER BY rowid DESC").all<{ payload: string }>();
    return results.map(row => JSON.parse(row.payload) as Order);
  }
  async updateOrder(id: string, status: Order["status"]): Promise<Order | undefined> {
    const row = await this.db.prepare("SELECT payload FROM orders WHERE id=?").bind(id).first<{ payload: string }>();
    if (!row) return undefined;
    const order = JSON.parse(row.payload) as Order;
    if (order.status === "cancelled" && status !== "cancelled") throw new InputError("Cancelled enquiries cannot be reopened.");
    order.status = status;
    const result = await this.db.prepare("UPDATE orders SET payload=? WHERE id=? AND (json_extract(payload, '$.status')!='cancelled' OR ?='cancelled')")
      .bind(JSON.stringify(order), id, status).run();
    if (!result.meta.changes) throw new InputError("The enquiry changed in another session. Reload the studio.");
    return order;
  }
}
