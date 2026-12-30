import "server-only";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList, isIP } from "node:net";
import type { ScoutLead } from "./schemas";

// Only independently reviewed public search results enter this check.
// Never send profile information, authorization, cookies or a referrer.
const blocked = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(network, bits);

export function publicAddress(ip: string) {
  return isIP(ip) === 4 && !blocked.check(ip);
}

export function publicLink(raw: string): URL | null {
  try {
    const page = new URL(raw);
    if (
      page.protocol !== "https:" ||
      page.username ||
      page.password ||
      page.port ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(page.hostname) ||
      /\.(?:local|localhost|internal|invalid|home|test)$/i.test(page.hostname)
    )
      return null;
    return page;
  } catch {
    return null;
  }
}

type Page = { status: "available" | "gone" | "unknown"; text?: string; redirect?: string };
const unknown: Page = { status: "unknown" };

async function pageOnce(url: URL, readText: boolean, signal: AbortSignal): Promise<Page> {
  const { address } = await lookup(url.hostname, { family: 4 });
  if (!publicAddress(address) || signal.aborted) return unknown;
  return new Promise((resolve) => {
    // Pin the validated address, retaining normal hostname and TLS checks.
    const req = get(
      url,
      {
        agent: false,
        signal,
        family: 4,
        lookup: (_name, _options, cb) => cb(null, address, 4),
        headers: {
          "accept-encoding": "identity",
          accept: "text/html,text/plain,*/*;q=0.1",
          "user-agent": "NextMoveB/1.0 (public source verification)",
        },
      },
      (res) => {
        const code = res.statusCode ?? 0;
        const stop = (value: Page) => {
          resolve(value);
          res.destroy();
        };
        res.on("error", () => resolve(unknown));
        if (code === 404 || code === 410) return stop({ status: "gone" });
        if (code >= 300 && code < 400 && res.headers.location)
          return stop({ status: "unknown", redirect: res.headers.location });
        if (code !== 200) return stop(unknown);
        if (
          !readText ||
          !/^text\/(html|plain)/i.test(res.headers["content-type"] ?? "") ||
          (res.headers["content-encoding"] && res.headers["content-encoding"] !== "identity")
        ) {
          return stop({ status: "available" });
        }
        let bytes = 0;
        const parts: Buffer[] = [];
        const finish = () => stop({ status: "available", text: Buffer.concat(parts).toString("utf8") });
        res.on("data", (part: Buffer) => {
          parts.push(part);
          bytes += part.length;
          if (bytes >= 1_000_000) finish();
        });
        res.on("end", finish);
      },
    );
    req.on("error", () => resolve(unknown));
  });
}

async function readPage(raw: string, readText: boolean): Promise<Page> {
  const signal = AbortSignal.timeout(5000);
  const task = async () => {
    let url = publicLink(raw);
    for (let hop = 0; url && hop <= 2; hop++) {
      const page = await pageOnce(url, readText, signal);
      if (!page.redirect) return page;
      const dest = publicLink(new URL(page.redirect, url).href);
      if (!dest || dest.hostname.replace(/^www\./, "") !== url.hostname.replace(/^www\./, "")) return unknown;
      url = dest;
    }
    return unknown;
  };
  return Promise.race([
    task().catch(() => unknown),
    new Promise<Page>((resolve) => {
      signal.addEventListener("abort", () => resolve(unknown), { once: true });
    }),
  ]);
}

// Extract amounts, not dates, counts of customers or numbers of work hours.
export function amounts(value: string) {
  const numbers =
    value
      .replace(/,/g, "")
      .match(
        /(?:[$£€]|\b(?:USD|CAD|GBP|EUR)\s*)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:%|percent\b|dollars\b|USD\b|CAD\b|euros\b)/gi,
      ) ?? [];
  return numbers.map((n) => {
    const unit = /%|percent/i.test(n)
      ? "%"
      : /€|EUR/i.test(n)
        ? "EUR"
        : /£|GBP/i.test(n)
          ? "GBP"
          : /CAD/i.test(n)
            ? "CAD"
            : "USD";
    return unit + Number(n.match(/\d+(?:\.\d+)?/)?.[0]);
  });
}

export function amountOnPage(terms: string, html: string) {
  const visible = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]{1,500}>/g, " ")
    .replace(/&(?:#36|dollar);/gi, "$")
    .replace(/&nbsp;/gi, " ");
  const found = new Set(amounts(visible));
  const claimed = amounts(terms);
  return claimed.length > 0 && claimed.every((n) => found.has(n));
}

/** A provider's page is required. Losing an optional buyer page turns
 * access back into a question. Never carry over an unconfirmed price. */
export function applySourceChecks(candidate: ScoutLead, offer: Page, buyer?: Page) {
  const { lead } = candidate;
  if (offer.status === "gone") return false;
  if (!lead.first_buyer || buyer?.status === "gone") {
    if (!lead.test_plan) return false;
    delete lead.first_buyer;
    lead.acquisition = lead.test_plan.route;
  }
  lead.source_checked_at = new Date().toISOString();
  const terms = lead.test_plan ? lead.published_terms : lead.first_evidence;
  const matched = !!terms && !!offer.text && amountOnPage(terms, offer.text);
  if (!matched) delete lead.published_terms;
  lead.price_check = matched ? "matched" : "search";
  return true;
}

export async function checkSources(candidate: ScoutLead) {
  const { lead } = candidate;
  const route = lead.first_buyer?.source.url;
  const offer = lead.sources[0]?.url;
  if (!offer || (!route && !lead.test_plan)) return false;
  const [price, buyer] = await Promise.all([
    readPage(offer, !lead.test_plan || !!lead.published_terms),
    route ? readPage(route, false) : undefined,
  ]);
  return applySourceChecks(candidate, price, buyer);
}
