import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parseEnv } from "node:util";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import snapshot from "./catalog.ts";

loadEnvFile(join(homedir(), ".config/cloudflare/api.env"));
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!account || !token) throw new Error("External Cloudflare account credentials are required.");
async function cloudflare(path, method = "GET", body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(`Cloudflare ${method} ${path} failed (HTTP ${response.status}).`);
  return result.result;
}

const databases = await cloudflare("/d1/database");
let database = databases.find(item => item.name === "bridal-catalog");
if (!database) database = await cloudflare("/d1/database", "POST", { name: "bridal-catalog" });
const configPath = new URL("./api.wrangler.jsonc", import.meta.url);
const config = JSON.parse(readFileSync(configPath, "utf8"));
config.d1_databases = [{
  binding: "DB", database_name: "bridal-catalog", database_id: database.uuid, migrations_dir: "migrations"
}];
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
const migration = spawnSync("npm", [
  "exec", "-w", "@bridal-demo/next", "--", "wrangler", "d1", "migrations", "apply", "DB",
  "--remote", "--config", resolve("deployment/api.wrangler.jsonc")
], { stdio: "inherit", env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" } });
if (migration.error) throw migration.error;
if (migration.status !== 0) throw new Error("Hosted database migration failed.");
const query = (sql, params = []) => cloudflare(`/d1/database/${database.uuid}/query`, "POST", { sql, params });
const count = await query("SELECT COUNT(*) AS count FROM settings");
if (!count[0].results[0].count) {
  for (const product of snapshot.products) {
    await query("INSERT OR IGNORE INTO products (id, payload) VALUES (?, ?)", [product.id, JSON.stringify(product)]);
  }
  await query("INSERT INTO settings (id, payload) VALUES (1, ?)", [JSON.stringify(snapshot.settings)]);
  console.log("Initialized hosted content from the published catalog snapshot. Remote inventory was not modified.");
}

const passwordFile = join(homedir(), ".config/cloudflare/bridal-admin.env");
if (!existsSync(passwordFile)) {
  writeFileSync(passwordFile, `ADMIN_PASSWORD=${randomBytes(32).toString("base64url")}\n`, { flag: "wx", mode: 0o600 });
}
chmodSync(passwordFile, 0o600);
const { ADMIN_PASSWORD: password } = parseEnv(readFileSync(passwordFile, "utf8"));
if (!password || !/^[A-Za-z0-9_-]{43,}$/.test(password)) {
  throw new Error("The hosted admin password must be a generated high-entropy value of at least 43 base64url characters.");
}
await cloudflare("/workers/scripts/bridal-catalog/secrets", "PUT", {
  name: "ADMIN_PASSWORD_HASH", type: "secret_text", text: createHash("sha256").update(password).digest("hex")
});
await query("DELETE FROM admin_sessions");
console.log(`Hosted admin credential is stored only in ${passwordFile} (owner-readable). Hosted sessions were revoked.`);
