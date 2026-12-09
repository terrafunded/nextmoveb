import "server-only";
import { config } from "@/lib/config";
import { internalToken } from "./token";

/** Where the worker can be reached, most dependable first. */
function baseUrls(): string[] {
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const all = [config.workerUrl, production ? `https://${production}` : "", config.appUrl];
  return [...new Set(all.filter(Boolean))];
}

/** The same site, with or without "www". */
function sameSite(a: string, b: string): boolean {
  const host = (url: string) => new URL(url).host.toLowerCase().replace(/^www\./, "");
  try {
    return host(a) === host(b);
  } catch {
    return false;
  }
}

/**
 * Starts the worker in its own invocation and returns as soon as the host has
 * accepted the request. Never throws.
 */
export async function kickWorker(): Promise<void> {
  const token = internalToken();
  if (!token) return;
  for (const base of baseUrls()) {
    try {
      let url = `${base}/api/cron/work?detach=1`;
      let accepted = false;
      // Redirects are followed by hand (for example to the "www" address), because
      // an automatic redirect to another host would drop the authorization header.
      for (let hop = 0; hop < 3; hop++) {
        const response = await fetch(url, {
          headers: { authorization: `Bearer ${token}` },
          cache: "no-store",
          redirect: "manual",
          signal: AbortSignal.timeout(4000),
        });
        accepted = response.status === 202;
        const location =
          response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
        if (!location) break;
        const next = new URL(location, url).toString();
        if (!sameSite(next, url)) break;
        url = next;
      }
      if (accepted) return;
    } catch {
      // Try the next address. Starting the worker is best effort: the cron picks
      // the queue up anyway.
    }
  }
}
