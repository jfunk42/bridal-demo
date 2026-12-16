import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { API_PATH, sampleAssociates, sampleContacts, sampleGowns, seedProducts, type SampleSpecialOrder, type SpecialOrder } from "@bridal-demo/core";
import { z } from "zod";
import { Store, InputError } from "./store.ts";
import { dressArt } from "./art.ts";
import { configuredInventory, InventoryError, type InventoryGateway } from "./inventory.ts";
import { purchasingRoute } from "./purchasing.ts";
import { configuredGeocoder, GeocodingError, googleGeocoder, locationQuerySchema, type LocationLookup } from "./geocoding.ts";
import { loginSchema, orderSchema, orderStatusSchema, productSchema, productUpdateSchema, settingsSchema, showroomSchema } from "./schemas.ts";
const hash = (value: string) => createHash("sha256").update(value).digest();
const sampleSchema = z.strictObject({
  orderDate: z.iso.date(), eventDate: z.iso.date(), contact: z.enum(sampleContacts), associate: z.enum(sampleAssociates),
  percentPaid: z.number().int().min(0).max(100),
  items: z.array(z.strictObject({ gown: z.number().int().min(0).max(sampleGowns.length - 1),
    quantity: z.number().int().min(1).max(10), size: z.enum(["2", "4", "6", "8", "10", "12", "14", "16", "18", "20"]) })).min(1).max(12)
}).refine(input => input.eventDate >= input.orderDate, { message: "Event date must be on or after the order date." });

export function createApp(store: Store, inventory: InventoryGateway, password = "local-demo",
  lookup: LocationLookup = googleGeocoder(undefined), addSampleOrder?: (input: SampleSpecialOrder) => SpecialOrder) {
  const sessions = new Map<string, number>();
  const allowedOrigins = new Set([3000, 3001, 3002].flatMap(port => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]));
  const attempts = new Map<string, { count: number; until: number }>();
  const locationAttempts = new Map<string, { count: number; until: number }>();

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
      if (route === "/geocode" && method === "POST") {
        const result = locationQuerySchema.safeParse(await read(req));
        if (!result.success) throw new InputError("Enter an address or ZIP code (2-500 characters).");
        for (const [key, value] of locationAttempts) if (value.until <= Date.now()) locationAttempts.delete(key);
        const address = req.socket.remoteAddress ?? "local";
        const attempt = locationAttempts.get(address) ?? { count: 0, until: Date.now() + 60000 };
        if (attempt.count >= 10) return json(res, 429, { error: "Too many location searches. Try again in a minute." });
        attempt.count += 1; locationAttempts.set(address, attempt);
        return json(res, 200, await lookup(result.data.address));
      }
      if (route === "/session" && method === "GET") {
        const authenticated = loggedIn(req);
        return json(res, 200, { authenticated, ...(authenticated && addSampleOrder ? { sampleOrders: true } : {}) });
      }
      if (route === "/session" && method === "POST") {
        const address = req.socket.remoteAddress ?? "local";
        const attempt = attempts.get(address);
        if (attempt && attempt.until > Date.now() && attempt.count >= 10) return json(res, 429, { error: "Too many attempts. Try again in a minute." });
        const result = loginSchema.safeParse(await read(req));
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
      if (route === "/posTransactions" && method === "POST" && addSampleOrder) {
        if (origin !== "http://localhost:3002" && origin !== "http://127.0.0.1:3002") {
          return json(res, 403, { error: "Sample orders require the studio origin." });
        }
        const input = sampleSchema.safeParse(await read(req));
        if (!input.success) throw new InputError(input.error.issues[0].message);
        return json(res, 201, addSampleOrder(input.data));
      }
      if (/^\/(?:posTransactions|purchaseOrders)\//.test(route)) {
        if (!inventory.purchasing) return json(res, 503, { error: "Special-order purchasing is not configured on this server." });
        const result = await purchasingRoute(route, method, inventory.purchasing, () => read(req),
          origin === "http://localhost:3002" || origin === "http://127.0.0.1:3002");
        if (result) return json(res, result.status, result.body);
      }
      if (route === "/showrooms" && method === "GET") return json(res, 200, await inventory.showrooms());
      const showroomId = route.match(/^\/showrooms\/([1-9]\d*)$/)?.[1];
      if ((route === "/showrooms" && method === "POST") || (showroomId && method === "PATCH")) {
        const result = showroomSchema.safeParse(await read(req));
        if (!result.success) throw new InputError(result.error.issues[0].message);
        return json(res, showroomId ? 200 : 201, await inventory.saveShowroom(result.data, showroomId ? Number(showroomId) : undefined));
      }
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
        const result = productUpdateSchema.safeParse(await read(req));
        if (!result.success) throw new InputError(result.error.issues[0].message);
        const live = (await inventory.catalog([previous]))[0];
        const updated = { ...live, ...result.data };
        const changesInventory = ["stock", "description", "fabric", "trim", "colors", "retailerId", "sample"].some(key => Object.hasOwn(result.data, key));
        const product = changesInventory ? await inventory.save(updated, result.data.inventoryVersion) : updated;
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
        const result = orderStatusSchema.safeParse(await read(req));
        if (!result.success) throw new InputError("Choose a valid enquiry status.");
        const order = store.updateOrder(orderId, result.data.status);
        return json(res, order ? 200 : 404, order ?? { error: "Enquiry not found." });
      }
      return json(res, 404, { error: "Route not found." });
    } catch (error) {
      if (error instanceof InputError) return json(res, error.status, { error: error.message });
      if (error instanceof InventoryError) return json(res, error.status, { error: error.message });
      if (error instanceof GeocodingError) return json(res, error.status, { error: error.message });
      console.error("API request failed:", error);
      return json(res, 500, { error: "The local catalog service could not complete this request." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const file = process.env.API_DATA_FILE || resolve(import.meta.dirname, "../../../.data/bridal.sqlite");
  const store = new Store(file);
  const server = createApp(store, configuredInventory(), process.env.DEMO_ADMIN_PASSWORD || "local-demo", configuredGeocoder());
  const port = Number(process.env.API_PORT || 4100);
  server.listen(port, "127.0.0.1", () => console.log(`Catalog API: http://localhost:${port}`));
  const shutdown = () => server.close(() => { store.db.close(); process.exit(0); });
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
