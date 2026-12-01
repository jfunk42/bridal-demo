import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { loadEnvFile } from "node:process";
import type { Product } from "@bridal-demo/core";
import { configuredInventory } from "./inventory.ts";
import { showroomSchema } from "./schemas.ts";
import { Store } from "./store.ts";

const inventory = configuredInventory();
let products: Product[];
if (process.argv.includes("--hosted")) {
  loadEnvFile(join(homedir(), ".config/cloudflare/api.env"));
  const config = JSON.parse(readFileSync(resolve("deployment/api.wrangler.jsonc"), "utf8"));
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new Error("External Cloudflare credentials are required.");
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${config.d1_databases[0].database_id}/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql: "SELECT payload FROM products ORDER BY rowid" })
  });
  const data = await response.json() as { success: boolean; result: { results: { payload: string }[] }[] };
  if (!response.ok || !data.success) throw new Error(`Hosted content read failed (HTTP ${response.status}).`);
  products = data.result[0].results.map(row => JSON.parse(row.payload) as Product);
} else {
  const store = new Store(process.env.API_DATA_FILE || resolve(".data/bridal.sqlite"));
  try { products = store.products(true); }
  finally { store.db.close(); }
}

const fixtures = [
  ["american-fork", "American Fork", "American Fork", "UT", "84003", 40.3769, -111.7958, "America/Denver"],
  ["highland", "Highland", "Highland", "UT", "84003", 40.4255, -111.7943, "America/Denver"],
  ["pleasant-grove", "Pleasant Grove", "Pleasant Grove", "UT", "84062", 40.3641, -111.7385, "America/Denver"],
  ["beverly-hills", "Beverly Hills", "Beverly Hills", "CA", "90210", 34.0901, -118.4065, "America/Los_Angeles"],
  ["west-hollywood", "West Hollywood", "West Hollywood", "CA", "90069", 34.09, -118.3784, "America/Los_Angeles"],
  ["brentwood", "Brentwood", "Los Angeles", "CA", "90049", 34.0605, -118.4665, "America/Los_Angeles"]
] as const;
const assignments: Record<string, { showroom: string; trim: string }> = {
  "p-alba": { showroom: "american-fork", trim: "Clean satin edging" },
  "p-celeste": { showroom: "american-fork", trim: "Botanical lace applique" },
  "p-margot": { showroom: "highland", trim: "Covered buttons" },
  "p-junie": { showroom: "pleasant-grove", trim: "Delicate crepe straps" },
  "p-flora": { showroom: "beverly-hills", trim: "Floral embroidery" },
  "p-odette": { showroom: "west-hollywood", trim: "Satin piping" },
  "p-iris": { showroom: "brentwood", trim: "Soft chiffon pleats" },
  "p-seren": { showroom: "beverly-hills", trim: "Pearl beading" }
};
const selected = products.filter(product => Object.hasOwn(assignments, product.id));
if (selected.length !== Object.keys(assignments).length) throw new Error("Expected all eight original demo gowns; no changes made.");
const linked = await inventory.catalog(selected);
const showrooms = await inventory.showrooms();
mkdirSync(resolve(".data"), { recursive: true });
const backup = resolve(".data", `showroom-seed-${Date.now()}.json`);
writeFileSync(backup, JSON.stringify({ products: selected, inventory: linked, showrooms }, null, 2), { mode: 0o600, flag: "wx" });
console.log(`Pre-seed content and inventory projection saved to ${backup}`);

for (const [slug, name, city, state, zip, latitude, longitude, timeZoneId] of fixtures) {
  const retailerId = `bridal-demo:demo-${slug}`;
  const existing = showrooms.find(room => room.retailerId === retailerId);
  const input = showroomSchema.parse({
    retailerId, name: `Demo / ${name}`, city, state, zip, latitude, longitude, timeZoneId,
    address1: "Fictional showroom - not a retail address",
    address2: "Demo coordinates only; no visits or appointments", country: "US",
    ...(existing?.locationId ? { locationId: existing.locationId, version: existing.version } : {})
  });
  await inventory.saveShowroom(input, existing?.id);
  console.log(`Demo showroom ready: ${name} (${zip})`);
}
for (const current of linked) {
  const editorial = selected.find(product => product.id === current.id)!;
  const assignment = assignments[current.id];
  await inventory.save({
    ...current,
    description: current.description || editorial.description,
    fabric: current.fabric || editorial.fabric,
    colors: current.colors.length ? current.colors : editorial.colors,
    trim: current.trim || assignment.trim,
    retailerId: `bridal-demo:demo-${assignment.showroom}`, sample: true
  }, current.inventoryVersion);
  console.log(`Demo sample assigned: ${current.name}; stock unchanged (${current.stock})`);
}
console.log("Six fictional showrooms are ready near 84003 and 90210. No real stores or availability are represented.");
