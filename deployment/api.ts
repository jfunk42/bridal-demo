import { randomUUID } from "node:crypto";
import { API_PATH, purchasingRoutes, seedProducts, type Catalog } from "@bridal-demo/core";
import { dressArt } from "../apps/api/src/art.ts";
import { demoInventoryBase, InventoryError, RemoteInventory, type InventoryGateway } from "../apps/api/src/inventory.ts";
import { purchasingRoute, sampleOrderSchema } from "../apps/api/src/purchasing.ts";
import { InputError, loginSchema, orderStatusSchema, productSchema, productUpdateSchema, settingsSchema, showroomSchema } from "../apps/api/src/schemas.ts";
import { HostedStore, type Database } from "./hosted-store.ts";
import { HostedAuth } from "./hosted-auth.ts";
import { GeocodingError, googleGeocoder, locationQuerySchema, type LocationLookup } from "../apps/api/src/geocoding.ts";

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
interface Env {
  INVENTORY_API_TOKEN: string;
  INVENTORY_API_BASE?: string;
  BRIDAL_HOSTED_PURCHASING?: string;
  BRIDAL_HOSTED_ORDER_BUILDER?: string;
  ADMIN_PASSWORD_HASH: string;
  DB: Database;
  RATE_LIMIT: RateLimiter;
  LOGIN_RATE_LIMIT: RateLimiter;
  GEOCODE_RATE_LIMIT: RateLimiter;
  GOOGLE_MAPS_API_KEY?: string;
}

async function readJson(request: Request): Promise<unknown> {
  if (!request.body) throw new InputError("Request must contain valid JSON.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 65536) {
      await reader.cancel();
      throw new InputError("Request is too large.");
    }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new InputError("Request must contain valid JSON."); }
}

export function createPublicApi(inventory: (env: Env) => InventoryGateway = env =>
  new RemoteInventory(env.INVENTORY_API_BASE || demoInventoryBase, env.INVENTORY_API_TOKEN,
    env.BRIDAL_HOSTED_PURCHASING === "1" && "hosted-demo"),
  geocoder: (env: Env) => LocationLookup = env => googleGeocoder(env.GOOGLE_MAPS_API_KEY)) {
  return {
    async fetch(request: Request, env: Env) {
      const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, {
        status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers }
      });
      const url = new URL(request.url);
      if (url.protocol !== "https:") return json({ error: "HTTPS is required." }, 403);
      const path = url.pathname;
      if (request.headers.has("origin") && request.headers.get("origin") !== "https://demo.jfunk42.com") {
        return json({ error: "This origin is not allowed." }, 403);
      }
      if (request.method !== "GET" && request.headers.get("origin") !== "https://demo.jfunk42.com") {
        return json({ error: "A same-origin request is required." }, 403);
      }
      if (!path.startsWith("/bridal/api/")) return json({ error: "Route not found." }, 404);
      const route = path.slice("/bridal/api".length);
      try {
        const store = new HostedStore(env.DB);
        const auth = new HostedAuth(env.DB, env.ADMIN_PASSWORD_HASH);
        if (request.method === "GET" && route.startsWith("/media/") && route.endsWith(".svg")) {
          const id = route.slice(7, -4);
          const study = /^study-([0-7])$/.exec(id);
          const product = study ? seedProducts[Number(study[1])] : await store.product(id);
          if (!product || (!study && !product.published && !await auth.authenticated(request))) return json({ error: "Artwork not found." }, 404);
          return new Response(dressArt(product), {
            headers: { "Content-Type": "image/svg+xml", "Cache-Control": product.published ? "public, max-age=60" : "private, no-store", "X-Content-Type-Options": "nosniff" }
          });
        }
        const { success } = await env.RATE_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "server" });
        if (!success) return json({ error: "Too many requests. Please try again shortly." }, 429);
        if (!route.startsWith(`${API_PATH}/`)) return json({ error: "Route not found." }, 404);
        const endpoint = route.slice(API_PATH.length);
        const method = request.method;
        if (endpoint === "/geocode" && method === "POST") {
          const result = locationQuerySchema.safeParse(await readJson(request));
          if (!result.success) throw new InputError("Enter an address or ZIP code (2-500 characters).");
          const attempt = await env.GEOCODE_RATE_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
          if (!attempt.success) return json({ error: "Too many location searches. Try again in a minute." }, 429);
          return json(await geocoder(env)(result.data.address));
        }
        const purchasing = env.BRIDAL_HOSTED_PURCHASING === "1";
        const sampleOrders = purchasing && env.BRIDAL_HOSTED_ORDER_BUILDER === "1";
        const studioSession = (authenticated: boolean) => ({
          authenticated, ...(authenticated && purchasing ? { purchasing: true } : {}),
          ...(authenticated && sampleOrders ? { sampleOrders: true } : {})
        });
        if (endpoint === "/session" && method === "GET") return json(studioSession(await auth.authenticated(request)));
        if (endpoint === "/session" && method === "POST") {
          const attempt = await env.LOGIN_RATE_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
          if (!attempt.success) return json({ error: "Too many login attempts. Try again in a minute." }, 429);
          const result = loginSchema.safeParse(await readJson(request));
          if (!result.success) throw new InputError("Enter a valid studio password.");
          const cookie = await auth.login(result.data.password);
          return cookie
            ? json(studioSession(true), 200, { "Set-Cookie": cookie })
            : json({ error: "The studio password is incorrect." }, 401);
        }
        if (endpoint === "/session" && method === "DELETE") {
          return json({ authenticated: false }, 200, { "Set-Cookie": await auth.logout(request) });
        }
        if (endpoint === "/catalog" && method === "GET") {
          const catalog: Catalog = { products: await inventory(env).catalog(await store.products()), settings: await store.settings() };
          return json(catalog);
        }
        if (!await auth.authenticated(request)) return json({ error: "Sign in to the studio to continue." }, 401);
        if (endpoint === purchasingRoutes.addSample && method === "POST" && sampleOrders) {
          const input = sampleOrderSchema.safeParse(await readJson(request));
          if (!input.success) throw new InputError(input.error.issues[0].message);
          const source = inventory(env);
          if (!source.addSampleOrder) return json({ error: "The hosted test order builder is not configured." }, 503);
          return json(await source.addSampleOrder(input.data), 201);
        }
        if (/^\/(?:posTransactions|purchaseOrders)(?:\/|$)/.test(endpoint)) {
          if (!purchasing) return json({ error: "Hosted purchasing is disabled." }, 404);
          const gateway = inventory(env).purchasing;
          if (!gateway) return json({ error: "Hosted purchasing is not configured." }, 503);
          const result = await purchasingRoute(endpoint, method, gateway, () => readJson(request),
            request.headers.get("origin") === "https://demo.jfunk42.com");
          return result ? json(result.body, result.status) : json({ error: "Purchasing route not found." }, 404);
        }
        if (endpoint === "/showrooms" && method === "GET") return json(await inventory(env).showrooms());
        const showroomId = endpoint.match(/^\/showrooms\/([1-9]\d*)$/)?.[1];
        if ((endpoint === "/showrooms" && method === "POST") || (showroomId && method === "PATCH")) {
          const result = showroomSchema.safeParse(await readJson(request));
          if (!result.success) throw new InputError(result.error.issues[0].message);
          return json(await inventory(env).saveShowroom(result.data, showroomId ? Number(showroomId) : undefined), showroomId ? 200 : 201);
        }
        if (endpoint === "/products" && method === "GET") return json(await inventory(env).catalog(await store.products(true)));
        if (endpoint === "/products" && method === "POST") {
          const result = productSchema.safeParse(await readJson(request));
          if (!result.success) throw new InputError(result.error.issues[0].message);
          const product = await inventory(env).create({ ...result.data, id: `p-${randomUUID()}` });
          return json(await store.saveProduct(product), 201);
        }
        const productId = endpoint.match(/^\/products\/([^/]+)$/)?.[1];
        if (productId && method === "PATCH") {
          const previous = await store.product(productId);
          if (!previous) return json({ error: "Gown not found." }, 404);
          const result = productUpdateSchema.safeParse(await readJson(request));
          if (!result.success) throw new InputError(result.error.issues[0].message);
          const live = (await inventory(env).catalog([previous]))[0];
          const updated = { ...live, ...result.data };
          const changesInventory = ["stock", "description", "fabric", "trim", "colors", "retailerId", "sample"].some(key => Object.hasOwn(result.data, key));
          const product = changesInventory ? await inventory(env).save(updated, result.data.inventoryVersion) : updated;
          return json(await store.saveProduct(product));
        }
        if (productId && method === "DELETE") {
          return await store.deleteProduct(productId)
            ? json({ deleted: true })
            : json({ error: "Gown not found." }, 404);
        }
        if (endpoint === "/settings" && method === "PATCH") {
          const result = settingsSchema.safeParse(await readJson(request));
          if (!result.success) throw new InputError(result.error.issues[0].message);
          return json(await store.saveSettings(result.data));
        }
        if (endpoint === "/orders" && method === "GET") return json(await store.orders());
        const orderId = endpoint.match(/^\/orders\/([^/]+)$/)?.[1];
        if (orderId && method === "PATCH") {
          const result = orderStatusSchema.safeParse(await readJson(request));
          if (!result.success) throw new InputError("Choose a valid enquiry status.");
          const order = await store.updateOrder(orderId, result.data.status);
          return order ? json(order) : json({ error: "Enquiry not found." }, 404);
        }
        return json({ error: "This public preview does not accept enquiries." }, 405);
      } catch (error) {
        if (error instanceof InputError) return json({ error: error.message }, error.status);
        if (error instanceof InventoryError) return json({ error: error.message }, error.status);
        if (error instanceof GeocodingError) return json({ error: error.message }, error.status);
        console.error("Hosted API request failed:", error instanceof Error ? error.message : "Unknown error");
        return json({ error: "The hosted service could not complete this request." }, 503);
      }
    }
  };
}

export default createPublicApi();
