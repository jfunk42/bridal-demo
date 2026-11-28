import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { initialSettings, seedProducts, type CartItem, type Order, type Product, type Settings } from "@bridal-demo/core";
import { InputError } from "./schemas.ts";
export { InputError } from "./schemas.ts";

export class Store {
  db: DatabaseSync;

  constructor(file: string) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);");
    const insert = this.db.prepare("INSERT OR IGNORE INTO products VALUES (?, ?)");
    if (!(this.db.prepare("SELECT COUNT(*) AS count FROM products").get() as { count: number }).count &&
        !this.db.prepare("SELECT id FROM settings WHERE id=1").get()) {
      for (const product of seedProducts) insert.run(product.id, JSON.stringify(product));
    }
    this.db.prepare("INSERT OR IGNORE INTO settings VALUES (1, ?)").run(JSON.stringify(initialSettings));
  }

  products(includeDrafts = false): Product[] {
    const products = this.db.prepare("SELECT payload FROM products").all().map(row => JSON.parse(row.payload as string) as Product);
    return products.filter(product => includeDrafts || product.published);
  }

  product(id: string): Product | undefined {
    const row = this.db.prepare("SELECT payload FROM products WHERE id=?").get(id);
    return row ? JSON.parse(row.payload as string) as Product : undefined;
  }

  saveProduct(product: Product) {
    this.db.prepare("INSERT INTO products VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").run(product.id, JSON.stringify(product));
    return product;
  }

  deleteProduct(id: string) {
    return this.db.prepare("DELETE FROM products WHERE id=?").run(id).changes > 0;
  }

  settings(): Settings {
    const row = this.db.prepare("SELECT payload FROM settings WHERE id=1").get()!;
    return JSON.parse(row.payload as string) as Settings;
  }

  saveSettings(settings: Settings) {
    this.db.prepare("UPDATE settings SET payload=? WHERE id=1").run(JSON.stringify(settings));
    return settings;
  }

  orders(): Order[] {
    return this.db.prepare("SELECT payload FROM orders ORDER BY rowid DESC").all().map(row => JSON.parse(row.payload as string) as Order);
  }

  placeOrder(items: CartItem[], storefront: Order["storefront"], availability: Product[]): Order {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const quantities = new Map<string, number>();
      const lines = items.map(item => {
        const product = availability.find(product => product.id === item.productId);
        if (!product?.published) throw new InputError("A selected gown is no longer available.");
        if (!product.sizes.includes(item.size) || !product.colors.includes(item.color)) throw new InputError("Please choose an available size and color.");
        quantities.set(product.id, (quantities.get(product.id) ?? 0) + item.quantity);
        return { ...item, name: product.name, price: product.price };
      });
      for (const [id, quantity] of quantities) {
        const product = availability.find(product => product.id === id)!;
        if (quantity > product.stock) throw new InputError(`Only ${product.stock} ${product.name} gowns are available.`);
      }
      const order: Order = {
        id: `BR-${randomUUID().slice(0, 8).toUpperCase()}`, createdAt: new Date().toISOString(),
        storefront, status: "new", inventoryReserved: false, items: lines, total: lines.reduce((sum, item) => sum + item.price * item.quantity, 0)
      };
      this.db.prepare("INSERT INTO orders VALUES (?, ?)").run(order.id, JSON.stringify(order));
      this.db.exec("COMMIT");
      return order;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  updateOrder(id: string, status: Order["status"]) {
    const order = this.orders().find(item => item.id === id);
    if (!order) return undefined;
    if (order.status === "cancelled" && status !== "cancelled") throw new InputError("Cancelled enquiries cannot be reopened.");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      order.status = status;
      this.db.prepare("UPDATE orders SET payload=? WHERE id=?").run(JSON.stringify(order), id);
      this.db.exec("COMMIT");
      return order;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}
