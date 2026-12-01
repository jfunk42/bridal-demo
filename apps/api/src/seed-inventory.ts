import { resolve } from "node:path";
import { configuredInventory } from "./inventory.ts";
import { Store } from "./store.ts";

const store = new Store(process.env.API_DATA_FILE || resolve(import.meta.dirname, "../../../.data/bridal.sqlite"));
try {
  const inventory = configuredInventory();
  for (const product of store.products(true)) {
    const linked = await inventory.create(product);
    if (process.argv.includes("--migrate-content")) {
      await inventory.save({
        ...product, stock: linked.stock,
        description: linked.description || product.description,
        fabric: linked.fabric || product.fabric, trim: linked.trim || product.trim || "",
        colors: linked.colors.length ? linked.colors : product.colors, retailerId: linked.retailerId,
        sample: linked.sample
      }, linked.inventoryVersion);
    }
    console.log(`Inventory linked: ${product.id}`);
  }
  console.log("Demo inventory initialized. Existing matching stock was left unchanged.");
  if (process.argv.includes("--migrate-content")) console.log("Missing gown descriptors were migrated from the saved editorial catalog; existing remote descriptors were retained.");
} finally { store.db.close(); }
