import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { API_PATH, fabrics, seedProducts, silhouettes, storefronts } from "@bridal-demo/core";
import { Store, InputError } from "./store.ts";
import { dressArt } from "./art.ts";
import { configuredInventory, InventoryError, type InventoryGateway } from "./inventory.ts";

const productSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(10).max(1500),
  price: z.number().int().min(100).max(10000000),
  compareAt: z.number().int().min(100).max(10000000).nullable(),
  silhouette: z.enum(silhouettes), fabric: z.enum(fabrics),
  sizes: z.array(z.string().trim().min(1).max(10)).min(1).max(30),
  colors: z.array(z.string().trim().min(1).max(30)).min(1).max(12),
  stock: z.number().int().min(0).max(10000),
  readyToShip: z.boolean(), featured: z.boolean(), published: z.boolean(),
  art: z.number().int().min(0).max(7)
}).strict();
const settingsSchema = z.object({
  announcement: z.string().trim().min(1).max(180),
  shippingDays: z.number().int().min(1).max(90),
  collectionTitle: z.string().trim().min(1).max(80)
}).strict();
const orderSchema = z.object({
  storefront: z.enum(storefronts),
  items: z.array(z.object({
    productId: z.string().max(80), size: z.string().max(10), color: z.string().max(30),
    quantity: z.number().int().min(1).max(5)
  }).strict()).min(1).max(20)
}).strict();
const hash = (value: string) => createHash("sha256").update(value).digest();

export function createApp(store: Store, inventory: InventoryGateway, password = "local-demo") {
  const sessions = new Map<string, number>();
  const allowedOrigins = new Set([3000, 3001, 3002].flatMap(port => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]));
  const attempts = new Map<string, { count: number; until: number }>();

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };
  const loggedIn = (req: IncomingMessage) => {
    const token = req.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith("bridal_session="))?.slice(15);
    return !!token && (sessions.get(token) ?? 0) > Date.now();
  };
  const read = async (req: IncomingMessage) => {
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of req) {
      length += Buffer.byteLength(chunk);
      if (length > 65536) throw new InputError("Request is too large.");
      chunks.push(Buffer.from(chunk));
    }
    try { return JSON.parse(Buffer.concat(chunks).toString()); }
    catch { throw new InputError("Request must contain valid JSON."); }
  };

  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.has(origin)) return json(res, 403, { error: "This origin is not allowed." });
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS" });
      return res.end();
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    try {
      if (path === "/health") return json(res, 200, { ok: true });
      if (path.startsWith("/media/") && path.endsWith(".svg")) {
        const id = path.slice(7, -4);
        const study = /^study-([0-7])$/.exec(id);
        const product = study ? seedProducts[Number(study[1])] : store.product(id);
        if (!product) return json(res, 404, { error: "Artwork not found." });
        res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=60" });
        return res.end(dressArt(product));
      }
      if (!path.startsWith(`${API_PATH}/`)) return json(res, 404, { error: "Route not found." });
      const route = path.slice(API_PATH.length);
      const method = req.method;
      if (route === "/session" && method === "GET") return json(res, 200, { authenticated: loggedIn(req) });
      if (route === "/session" && method === "POST") {
        const address = req.socket.remoteAddress ?? "local";
        const attempt = attempts.get(address);
        if (attempt && attempt.until > Date.now() && attempt.count >= 10) return json(res, 429, { error: "Too many attempts. Try again in a minute." });
        const result = z.object({ password: z.string().max(256) }).safeParse(await read(req));
        if (!result.success || !timingSafeEqual(hash(result.data.password), hash(password))) {
          attempts.set(address, { count: attempt && attempt.until > Date.now() ? attempt.count + 1 : 1, until: Date.now() + 60000 });
          return json(res, 401, { error: "The studio password is incorrect." });
        }
        attempts.delete(address);
        const token = randomBytes(32).toString("hex");
        sessions.set(token, Date.now() + 8 * 60 * 60 * 1000);
        res.setHeader("Set-Cookie", `bridal_session=${token}; HttpOnly; SameSite=Lax; Path=${API_PATH}; Max-Age=28800`);
        return json(res, 200, { authenticated: true });
      }
      if (route === "/session" && method === "DELETE") {
        const token = req.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith("bridal_session="))?.slice(15);
        if (token) sessions.delete(token);
        res.setHeader("Set-Cookie", `bridal_session=; HttpOnly; SameSite=Lax; Path=${API_PATH}; Max-Age=0`);
        return json(res, 200, { authenticated: false });
      }
      if (route === "/catalog" && method === "GET") return json(res, 200, { products: await inventory.catalog(store.products()), settings: store.settings() });
      if (route === "/orders" && method === "POST") {
        const result = orderSchema.safeParse(await read(req));
        if (!result.success) throw new InputError("Choose valid items, sizes, colors and quantities.");
        return json(res, 201, store.placeOrder(result.data.items, result.data.storefront, await inventory.catalog(store.products())));
      }
      if (!loggedIn(req)) return json(res, 401, { error: "Sign in to the studio to continue." });
      if (route === "/products" && method === "GET") return json(res, 200, await inventory.catalog(store.products(true)));
      if (route === "/products" && method === "POST") {
        const result = productSchema.safeParse(await read(req));
        if (!result.success) throw new InputError(result.error.issues[0].message);
        const product = await inventory.create({ ...result.data, id: `p-${randomUUID()}` });
        store.saveProduct(product);
        return json(res, 201, product);
      }
      const productId = route.match(/^\/products\/([^/]+)$/)?.[1];
      if (productId && method === "PATCH") {
        const previous = store.product(productId);
        if (!previous) return json(res, 404, { error: "Gown not found." });
        const result = productSchema.partial().extend({ inventoryVersion: z.number().int().positive().optional() }).safeParse(await read(req));
        if (!result.success) throw new InputError(result.error.issues[0].message);
        const updated = { ...previous, ...result.data };
        const product = result.data.stock === undefined
          ? (await inventory.catalog([updated]))[0]
          : await inventory.setStock(updated, result.data.stock, result.data.inventoryVersion);
        store.saveProduct(product);
        return json(res, 200, product);
      }
      if (productId && method === "DELETE") {
        if (!store.deleteProduct(productId)) return json(res, 404, { error: "Gown not found." });
        return json(res, 200, { deleted: true });
      }
      if (route === "/settings" && method === "PATCH") {
        const result = settingsSchema.safeParse(await read(req));
        if (!result.success) throw new InputError(result.error.issues[0].message);
        return json(res, 200, store.saveSettings(result.data));
      }
      if (route === "/orders" && method === "GET") return json(res, 200, store.orders());
      const orderId = route.match(/^\/orders\/([^/]+)$/)?.[1];
      if (orderId && method === "PATCH") {
        const result = z.object({ status: z.enum(["new", "confirmed", "fulfilled", "cancelled"]) }).strict().safeParse(await read(req));
        if (!result.success) throw new InputError("Choose a valid enquiry status.");
        const order = store.updateOrder(orderId, result.data.status);
        return json(res, order ? 200 : 404, order ?? { error: "Enquiry not found." });
      }
      return json(res, 404, { error: "Route not found." });
    } catch (error) {
      if (error instanceof InputError) return json(res, error.status, { error: error.message });
      if (error instanceof InventoryError) return json(res, error.status, { error: error.message });
      console.error("API request failed:", error);
      return json(res, 500, { error: "The local catalog service could not complete this request." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const file = process.env.API_DATA_FILE || resolve(import.meta.dirname, "../../../.data/bridal.sqlite");
  const store = new Store(file);
  const server = createApp(store, configuredInventory(), process.env.DEMO_ADMIN_PASSWORD || "local-demo");
  const port = Number(process.env.API_PORT || 4100);
  server.listen(port, "127.0.0.1", () => console.log(`Catalog API: http://localhost:${port}`));
  const shutdown = () => server.close(() => { store.db.close(); process.exit(0); });
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
