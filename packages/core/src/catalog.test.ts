import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultFilters, filterProducts, seedProducts } from "./index.ts";

test("catalog combines search, silhouette, price and favorites without mutating input", () => {
  const products = [...seedProducts];
  const result = filterProducts(products, {
    ...defaultFilters, search: "ALBA", silhouette: "A-line", maxPrice: 130000, favoritesOnly: true
  }, ["p-alba"]);
  assert.deepEqual(result.map(product => product.id), ["p-alba"]);
  assert.deepEqual(products, seedProducts);
});

test("quick-ship excludes unavailable products and sorting uses numeric prices", () => {
  const products = seedProducts.map(product => ({ ...product, stock: product.id === "p-junie" ? 0 : product.stock }));
  const result = filterProducts(products, { ...defaultFilters, sort: "price-asc" });
  assert.equal(result.some(product => product.id === "p-junie"), false);
  assert.ok(result[0].price < result.at(-1)!.price);
});
