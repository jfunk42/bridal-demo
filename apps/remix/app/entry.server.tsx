import type { EntryContext } from "@remix-run/node";
import { RemixServer } from "@remix-run/react";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server.browser";

export default async function handleRequest(
  request: Request,
  status: number,
  headers: Headers,
  context: EntryContext
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  const clearAbortTimeout = () => clearTimeout(timeout);
  const body = await renderToReadableStream(<RemixServer context={context} url={request.url} />, {
    signal: controller.signal,
    onError(error) {
      status = 500;
      console.error("Remix render failed:", error);
    }
  }).catch(error => { clearAbortTimeout(); throw error; });
  void body.allReady.then(clearAbortTimeout, clearAbortTimeout);
  if (isbot(request.headers.get("user-agent") || "")) await body.allReady;
  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(body, { status, headers });
}
