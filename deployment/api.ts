import { API_PATH, seedProducts, type Catalog } from "@bridal-demo/core";
import { dressArt } from "../apps/api/src/art.ts";
import { InventoryError, RemoteInventory, type InventoryGateway } from "../apps/api/src/inventory.ts";
import snapshot from "./catalog.ts";

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
interface Env {
  INVENTORY_API_TOKEN: string;
  RATE_LIMIT: RateLimiter;
}

export function createPublicApi(inventory: (env: Env) => InventoryGateway = env =>
  new RemoteInventory("https://demo.jfunk42.com/inventory_api/", env.INVENTORY_API_TOKEN)) {
  return {
    async fetch(request: Request, env: Env) {
      const json = (body: unknown, status = 200) => Response.json(body, {
        status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
      });
      const path = new URL(request.url).pathname;
      if (request.method !== "GET") return json({ error: "This public preview is read-only." }, 405);
      if (request.headers.has("origin") && request.headers.get("origin") !== "https://demo.jfunk42.com") {
        return json({ error: "This origin is not allowed." }, 403);
      }
      if (!path.startsWith("/bridal/api/")) return json({ error: "Route not found." }, 404);
      const route = path.slice("/bridal/api".length);
      if (route.startsWith("/media/") && route.endsWith(".svg")) {
        const id = route.slice(7, -4);
        const study = /^study-([0-7])$/.exec(id);
        const product = study ? seedProducts[Number(study[1])] : snapshot.products.find(product => product.id === id);
        if (!product) return json({ error: "Artwork not found." }, 404);
        return new Response(dressArt(product), {
          headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" }
        });
      }
      if (route !== `${API_PATH}/catalog`) return json({ error: "Route not found." }, 404);
      const { success } = await env.RATE_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "server" });
      if (!success) return json({ error: "Too many catalog requests. Please try again shortly." }, 429);
      try {
        const catalog: Catalog = {
          products: await inventory(env).catalog(snapshot.products),
          settings: snapshot.settings
        };
        return json(catalog);
      } catch (error) {
        if (error instanceof InventoryError) return json({ error: error.message }, error.status);
        console.error("Public catalog request failed:", error instanceof Error ? error.message : "Unknown error");
        return json({ error: "The public catalog could not complete this request." }, 503);
      }
    }
  };
}

export default createPublicApi();
