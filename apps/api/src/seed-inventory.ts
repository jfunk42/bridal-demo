import { resolve } from "node:path";
import { configuredInventory } from "./inventory.ts";
import { Store } from "./store.ts";

const store = new Store(process.env.API_DATA_FILE || resolve(import.meta.dirname, "../../../.data/bridal.sqlite"));
try {
  const inventory = configuredInventory();
  for (const product of store.products(true)) {
    await inventory.create(product);
    console.log(`Inventory linked: ${product.id}`);
  }
  console.log("Demo inventory initialized. Existing matching stock was left unchanged.");
} finally { store.db.close(); }
