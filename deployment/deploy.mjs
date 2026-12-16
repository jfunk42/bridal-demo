import { loadEnvFile } from "node:process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";

loadEnvFile(join(homedir(), ".config/cloudflare/api.env"));
loadEnvFile(process.env.INVENTORY_ENV_FILE || join(homedir(), ".config/cloudflare/inventory-api.env"));
const googleFile = process.env.GOOGLE_MAPS_ENV_FILE || join(homedir(), ".config/google/maps.env");
if (!isAbsolute(googleFile)) throw new Error("GOOGLE_MAPS_ENV_FILE must be an absolute path.");
if (existsSync(googleFile)) loadEnvFile(googleFile);
for (const name of ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "INVENTORY_API_TOKEN"]) {
  if (!process.env[name]) throw new Error(`${name} must be provided externally.`);
}
const env = {
  ...process.env,
  BRIDAL_PUBLIC: "1",
  API_SERVER_BASE: "https://bridal-catalog.jfunk42-demo.workers.dev/bridal/api",
  NITRO_PRESET: "cloudflare_module",
  WRANGLER_SEND_METRICS: "false",
  NEXT_TELEMETRY_DISABLED: "1",
  NUXT_TELEMETRY_DISABLED: "1",
  CI: "true"
};
delete env.INVENTORY_API_TOKEN;
delete env.GOOGLE_MAPS_API_KEY;
function run(args, input) {
  const result = spawnSync("npm", args, { env, stdio: input ? ["pipe", "inherit", "inherit"] : "inherit", input });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Deployment command failed: npm ${args.join(" ")}`);
}
function wrangler(args, config, input) {
  run(["exec", "-w", "@bridal-demo/next", "--", "wrangler", ...args, "--config", resolve(config)], input);
}

if (process.env.BRIDAL_PROVISION_ADMIN === "1") run(["run", "admin:provision"]);
wrangler(["deploy", "--var", `BRIDAL_HOSTED_PURCHASING:${process.env.BRIDAL_HOSTED_PURCHASING === "1" ? "1" : "0"}`,
  "--var", `BRIDAL_HOSTED_ORDER_BUILDER:${process.env.BRIDAL_HOSTED_ORDER_BUILDER === "1" ? "1" : "0"}`],
  "deployment/api.wrangler.jsonc");
wrangler(["secret", "put", "INVENTORY_API_TOKEN"], "deployment/api.wrangler.jsonc", process.env.INVENTORY_API_TOKEN);
if (process.env.GOOGLE_MAPS_API_KEY) {
  wrangler(["secret", "put", "GOOGLE_MAPS_API_KEY"], "deployment/api.wrangler.jsonc", process.env.GOOGLE_MAPS_API_KEY);
} else {
  console.warn("No local GOOGLE_MAPS_API_KEY supplied; any existing hosted Google secret is unchanged. Address lookup requires that secret.");
}
run(["run", "build", "-w", "@bridal-demo/remix"]);
wrangler(["deploy"], "deployment/remix.wrangler.jsonc");
run(["run", "build", "-w", "@bridal-demo/nuxt"]);
wrangler(["deploy"], "deployment/nuxt.wrangler.jsonc");
run(["exec", "-w", "@bridal-demo/next", "--", "opennextjs-cloudflare", "build"]);
wrangler(["deploy"], "apps/next/wrangler.jsonc");
wrangler(["deploy"], "deployment/router.wrangler.jsonc");
