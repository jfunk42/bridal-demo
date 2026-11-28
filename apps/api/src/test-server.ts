import { resolve } from "node:path";
import { createApp } from "./server.ts";
import { Store } from "./store.ts";
import { TestInventory } from "./test-inventory.ts";

if (process.env.NODE_ENV !== "test") throw new Error("The in-memory inventory server is only available to explicit test runs.");
const store = new Store(process.env.API_DATA_FILE || resolve(import.meta.dirname, "../../../.data/browser-tests.sqlite"));
const server = createApp(store, new TestInventory(store.products(true)));
server.listen(4100, "127.0.0.1");
const shutdown = () => server.close(() => { store.db.close(); process.exit(0); });
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
