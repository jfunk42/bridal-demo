import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { HostedAuth } from "./hosted-auth.ts";
import { testDatabase } from "./test-database.ts";

test("hosted sessions store only token hashes and reject expired and forged cookies", async t => {
  const { DB, sqlite, close } = testDatabase();
  t.after(close);
  const auth = new HostedAuth(DB, createHash("sha256").update("test-strong-password").digest("hex"));
  const cookie = await auth.login("test-strong-password");
  assert.ok(cookie);
  const tokenCookie = cookie.split(";")[0];
  const token = tokenCookie.split("=")[1];
  const row = sqlite.prepare("SELECT token_hash FROM admin_sessions").get()!;
  assert.notEqual(row.token_hash, token);
  assert.equal(await auth.authenticated(new Request("https://example.test", { headers: { Cookie: tokenCookie } })), true);
  assert.equal(await auth.authenticated(new Request("https://example.test", { headers: { Cookie: "__Secure-bridal_admin=forged" } })), false);
  sqlite.prepare("UPDATE admin_sessions SET expires=0").run();
  assert.equal(await auth.authenticated(new Request("https://example.test", { headers: { Cookie: tokenCookie } })), false);
});
