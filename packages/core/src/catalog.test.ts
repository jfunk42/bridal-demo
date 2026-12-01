import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultFilters, filterProducts, findNearbyGowns, seedProducts, type Showroom } from "./index.ts";

test("catalog combines search, silhouette, price and favorites without mutating input", () => {
  const products = [...seedProducts];
  const result = filterProducts(products, {
    ...defaultFilters, search: "ALBA", silhouette: ["A-line"], maxPrice: 130000, favoritesOnly: true
  }, ["p-alba"]);
  assert.deepEqual(result.map(product => product.id), ["p-alba"]);
  assert.deepEqual(products, seedProducts);
});

test("multiple silhouettes match any selection while other filters still combine", () => {
  const result = filterProducts(seedProducts, { ...defaultFilters, silhouette: ["A-line", "Ball gown"] });
  assert.deepEqual(result.map(product => product.id), ["p-alba", "p-margot", "p-flora", "p-iris", "p-seren"]);
  assert.deepEqual(filterProducts(seedProducts, { ...defaultFilters, silhouette: ["A-line", "Ball gown"], fabric: "Tulle" }).map(product => product.id), ["p-flora", "p-seren"]);
  assert.equal(filterProducts(seedProducts, { ...defaultFilters, silhouette: [] }).length, seedProducts.length);
});

test("quick-ship excludes unavailable products and sorting uses numeric prices", () => {
  const products = seedProducts.map(product => ({ ...product, stock: product.id === "p-junie" ? 0 : product.stock }));
  const result = filterProducts(products, { ...defaultFilters, sort: "price-asc" });
  assert.equal(result.some(product => product.id === "p-junie"), false);
  assert.ok(result[0].price < result.at(-1)!.price);
});

test("customer search matches description, fabric, color and trim", () => {
  const gown = { ...seedProducts[0], description: "Architectural draping", fabric: "Silk organza", colors: ["Blush"], trim: "Crystal beading" };
  for (const search of ["ARCHITECTURAL", "organza", "blush", "crystal"]) {
    assert.deepEqual(filterProducts([gown, seedProducts[1]], { ...defaultFilters, search }).map(product => product.id), [gown.id]);
  }
});

test("nearby gowns use physical coordinates, radius and positive sample stock without inventing locations", () => {
  const showroom: Showroom = {
    id: 21, retailerId: "bridal-demo:london", name: "London", address1: "1 Test Lane",
    address2: "", city: "London", state: "", zip: "", country: "GB", timeZoneId: "",
    latitude: 51.5, longitude: 0
  };
  const gown = { ...seedProducts[0], showroom, sample: true };
  const far = { ...gown, id: "far", showroom: { ...showroom, latitude: 52.5 } };
  assert.deepEqual(findNearbyGowns([
    far, gown, { ...gown, id: "unknown", showroom: undefined },
    { ...gown, id: "no-coords", showroom: { ...showroom, latitude: null, longitude: null } },
    { ...gown, id: "not-sample", sample: false }, { ...gown, id: "no-stock", stock: 0 },
    { ...gown, id: "draft", published: false }
  ], { latitude: 51.5, longitude: 0 }, 150).map(product => product.id), [gown.id, "far"]);
  assert.equal(findNearbyGowns([far], { latitude: 51.5, longitude: 0 }, 50).length, 0);
  assert.throws(() => findNearbyGowns([gown], { latitude: NaN, longitude: 0 }, 50), /valid coordinates/);
  const acrossDateline = { ...gown, showroom: { ...showroom, latitude: 0, longitude: -179.9 } };
  const result = findNearbyGowns([acrossDateline], { latitude: 0, longitude: 179.9 }, 25);
  assert.ok(result[0].distanceKm > 22 && result[0].distanceKm < 23);
});
