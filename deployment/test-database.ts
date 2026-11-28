import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Database, Statement } from "./hosted-store.ts";
import snapshot from "./catalog.ts";

export function testDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("./migrations/0001_hosted_catalog.sql", import.meta.url), "utf8"));
  for (const product of snapshot.products) {
    sqlite.prepare("INSERT INTO products VALUES (?, ?)").run(product.id, JSON.stringify(product));
  }
  sqlite.prepare("INSERT INTO settings VALUES (1, ?)").run(JSON.stringify(snapshot.settings));
  const DB: Database = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      let parameters: (string | number)[] = [];
      const wrapper: Statement = {
        bind(...values) { parameters = values; return wrapper; },
        async first<T>() { return (statement.get(...parameters) as T | undefined) ?? null; },
        async all<T>() { return { results: statement.all(...parameters) as T[] }; },
        async run() { return { meta: { changes: Number(statement.run(...parameters).changes) } }; }
      };
      return wrapper;
    }
  };
  return { DB, sqlite, close: () => sqlite.close() };
}
