import Head from "next/head";
import type { GetServerSideProps } from "next";
import { api, type Catalog } from "@bridal-demo/core";
import { Storefront } from "@bridal-demo/ui";

export const getServerSideProps: GetServerSideProps = async context => {
  try { return { props: { catalog: await api<Catalog>("/catalog", {}, process.env.API_SERVER_BASE), error: null } }; }
  catch (error) {
    console.error("Catalog request failed:", error);
    context.res.statusCode = 503;
    return { props: { catalog: null, error: "The catalog API is unavailable. Start the workspace with npm run dev, then refresh." } };
  }
};

export default function Home({ catalog, error }: { catalog: Catalog | null; error: string | null }) {
  const publicDemo = process.env.NEXT_PUBLIC_BRIDAL_PUBLIC === "1";
  return <><Head><title>Aisle / Archive | The ready-to-wed edit</title><meta name="description" content="An original editorial bridal collection. Thoughtful silhouettes, considered details, and a shorter wait." /><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>{catalog ? <Storefront initialCatalog={catalog} variant="editorial" publicDemo={publicDemo} apiBase={publicDemo ? "/bridal/api" : undefined} /> : <main className="service-error"><h1>The collection is taking a moment.</h1><p role="alert">{error}</p><a href={publicDemo ? "/bridal/next/" : "/"}>Try again</a></main>}</>;
}
