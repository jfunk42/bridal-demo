import type { RateLimiter } from "./api.ts";

interface Service {
  fetch(request: Request): Promise<Response>;
}
interface Env {
  REMIX: Service;
  NUXT: Service;
  NEXT: Service;
  CATALOG: Service;
  RATE_LIMIT: RateLimiter;
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    if (url.pathname === "/bridal" || url.pathname === "/bridal/") {
      return Response.redirect(`${url.origin}/bridal/remix/`, 302);
    }
    const match = /^\/bridal\/(remix|nuxt|next|api)(?:\/|$)/.exec(url.pathname);
    if (!match) return new Response("Not found", { status: 404 });
    if (match[1] !== "api" && request.method !== "GET" && request.method !== "HEAD") {
      return new Response("This public preview is read-only.", { status: 405 });
    }
    const { success } = await env.RATE_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
    if (!success) return new Response("Too many requests. Please try again shortly.", { status: 429 });
    const services = { remix: env.REMIX, nuxt: env.NUXT, next: env.NEXT, api: env.CATALOG };
    const service = services[match[1] as keyof typeof services];
    const upstream = await service.fetch(request);
    const response = new Response(upstream.body, upstream);
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    response.headers.set("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    return response;
  }
};
