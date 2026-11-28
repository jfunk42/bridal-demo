import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import type { Database } from "./hosted-store.ts";

const COOKIE = "__Secure-bridal_admin";
const COOKIE_PATH = "/bridal/api";
const SESSION_SECONDS = 8 * 60 * 60;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export class HostedAuth {
  private db: Database;
  private passwordHash: string;
  constructor(db: Database, passwordHash: string) { this.db = db; this.passwordHash = passwordHash; }

  private token(request: Request) {
    return request.headers.get("cookie")?.split(";").map(value => value.trim())
      .find(value => value.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  }
  async authenticated(request: Request) {
    const token = this.token(request);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
    const session = await this.db.prepare("SELECT expires FROM admin_sessions WHERE token_hash=?")
      .bind(hash(token)).first<{ expires: number }>();
    return !!session && session.expires > Date.now();
  }
  async login(password: string): Promise<string | null> {
    if (!/^[a-f0-9]{64}$/.test(this.passwordHash)) throw new Error("The hosted admin password is not configured.");
    if (!timingSafeEqual(Buffer.from(hash(password), "hex"), Buffer.from(this.passwordHash, "hex"))) return null;
    const token = randomBytes(32).toString("hex");
    await this.db.prepare("DELETE FROM admin_sessions WHERE expires<=?").bind(Date.now()).run();
    await this.db.prepare("INSERT INTO admin_sessions (token_hash, expires) VALUES (?, ?)")
      .bind(hash(token), Date.now() + SESSION_SECONDS * 1000).run();
    return `${COOKIE}=${token}; Secure; HttpOnly; SameSite=Strict; Path=${COOKIE_PATH}; Max-Age=${SESSION_SECONDS}`;
  }
  async logout(request: Request) {
    const token = this.token(request);
    if (token) await this.db.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(hash(token)).run();
    return `${COOKIE}=; Secure; HttpOnly; SameSite=Strict; Path=${COOKIE_PATH}; Max-Age=0`;
  }
}
