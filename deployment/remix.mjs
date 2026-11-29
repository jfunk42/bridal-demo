import { createRequestHandler } from "@remix-run/cloudflare";
import * as build from "../apps/remix/build/server/index.js";

const handle = createRequestHandler(build, "production");
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/bridal/remix/assets/") || url.pathname === "/bridal/remix/favicon.svg") {
      url.pathname = url.pathname.slice("/bridal/remix".length);
      return env.ASSETS.fetch(new Request(url, request));
    }
    return handle(request);
  }
};
