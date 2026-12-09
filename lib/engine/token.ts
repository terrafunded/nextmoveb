import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "@/lib/config";

/**
 * Token the engine uses to start its own worker. It is derived from the service
 * key, so it exists wherever the database is reachable and never has to be set.
 */
export function internalToken(): string {
  if (!config.supabaseServiceKey) return "";
  return createHmac("sha256", config.supabaseServiceKey).update("nm-internal-worker").digest("hex");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** True for the host's cron (CRON_SECRET) and for the engine's own kick. */
export function isAuthorized(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  if (config.cronSecret && same(header, `Bearer ${config.cronSecret}`)) return true;
  const token = internalToken();
  return token.length > 0 && same(header, `Bearer ${token}`);
}
