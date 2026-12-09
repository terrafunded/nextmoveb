import "server-only";
import { config } from "@/lib/config";
import { internalToken } from "./token";

function baseUrl(): string {
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return production ? `https://${production}` : config.appUrl;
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
  try {
    let url = `${baseUrl()}/api/cron/work?detach=1`;
    // Redirects are followed by hand (for example to the "www" address), because
    // an automatic redirect to another host would drop the authorization header.
    for (let hop = 0; hop < 3; hop++) {
      const response = await fetch(url, {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(2500),
      });
      const location =
        response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
      if (!location) break;
      const next = new URL(location, url).toString();
      if (!sameSite(next, url)) break;
      url = next;
    }
  } catch {
    // Starting the worker is best effort: the cron picks the queue up anyway.
  }
}
