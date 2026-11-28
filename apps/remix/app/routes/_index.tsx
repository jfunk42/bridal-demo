import { json, type MetaFunction } from "@remix-run/node";
import { useLoaderData, useRouteError } from "@remix-run/react";
import { api, type Catalog } from "@bridal-demo/core";
import { Storefront } from "@bridal-demo/ui";

export const meta: MetaFunction = () => [
  { title: "Ivory & Form | A beautiful beginning, sooner" },
  { name: "description", content: "Discover a thoughtfully curated collection of ready-to-ship bridal gowns. An original retail demo." }
];
export const loader = async () => json({
  catalog: await api<Catalog>("/catalog", {}, process.env.API_SERVER_BASE),
  publicDemo: process.env.BRIDAL_PUBLIC === "1",
  apiBase: process.env.PUBLIC_API_BASE
});
export default function Index() {
  const { catalog, publicDemo, apiBase } = useLoaderData<typeof loader>();
  return <Storefront initialCatalog={catalog} variant="retail" publicDemo={publicDemo} apiBase={apiBase} />;
}
export function ErrorBoundary() {
  const error = useRouteError();
  return <main className="service-error"><h1>The studio is taking a moment.</h1><p>{error instanceof Error ? error.message : "The catalog is unavailable."}</p><p>Start the catalog API with <code>npm run dev -w @bridal-demo/api</code>, then refresh.</p><a href="/">Try again</a></main>;
}
