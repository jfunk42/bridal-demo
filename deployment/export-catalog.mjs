import { writeFile } from "node:fs/promises";

const response = await fetch("http://127.0.0.1:4100/wp-json/bridal/v1/catalog");
if (!response.ok) throw new Error(`Catalog export failed: HTTP ${response.status}`);
const catalog = await response.json();
if (!Array.isArray(catalog.products) || !catalog.products.length || !catalog.settings) {
  throw new Error("Catalog export returned an invalid or empty catalog.");
}
await writeFile(new URL("./catalog.ts", import.meta.url), `import type { Catalog } from "@bridal-demo/core";\n\nexport default ${JSON.stringify(catalog, null, 2)} satisfies Catalog;\n`);
console.log(`Exported public content for ${catalog.products.length} gowns. Deployed stock is always fetched live.`);
