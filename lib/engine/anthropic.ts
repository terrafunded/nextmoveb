import "server-only";
import Anthropic, { APIError } from "@anthropic-ai/sdk";
import { config } from "@/lib/config";
import { getJourney, getSettings, monthCostUsd, recordUsage } from "@/lib/db";
import { nightOf } from "./store";

/**
 * One research session: the model searches the web, then hands back a structured
 * result by calling a "submit" tool. Every session is recorded in nm_usage with
 * its tokens, searches and cost, whether it worked or not.
 */

export type SessionFailure = "transient" | "timeout" | "not_ready" | "fatal" | "closed";

export class SessionError extends Error {
  /**
   * transient: the API was busy, try again later. timeout: the session did not fit
   * in its time. not_ready: the answer was incomplete. fatal: do not retry.
   * closed: the journey or a research limit stopped a running session.
   */
  readonly failure: SessionFailure;
  /** Usage billed before failure, so a job continuing with partial data
   * can include the same amount recorded in the monthly ledger. */
  cost_usd = 0;
  constructor(message: string, failure: SessionFailure = "fatal") {
    super(message);
    this.name = "SessionError";
    this.failure = failure;
  }
}

/** A job can span several paid requests. Stop before starting another one. */
export async function requireOpenJourney(): Promise<void> {
  if ((await getJourney()).done_at) throw new SessionError("The 90 days are closed.", "closed");
}

export type SubmitTool = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

export type SessionInput = {
  /** Label stored in nm_usage, including offline discovery and scout review. */
  kind: string;
  jobId: string | null;
  night?: string | null;
  system: string;
  user: string;
  tool: SubmitTool;
  /** Web searches allowed. Zero leaves the search tool out. */
  maxSearches: number;
  maxTokens: number;
  /** Small retrieval jobs only. Review, financial reasoning and reports keep the configured model. */
  economySearch?: boolean;
  blockedDomains?: string[];
  /** Addresses that count as known besides the ones this session finds. */
  knownUrls?: string[];
  /** Time allowed for the whole session. */
  budgetMs?: number;
  /**
   * Returns what is wrong with a submission, or nothing when it is acceptable.
   * The model gets one chance to correct it inside the same session.
   */
  validate?: (output: unknown) => string[];
};

export type SessionResult = {
  /** The submitted input, with unknown source addresses blanked. */
  output: unknown;
  searches: number;
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
  duration_ms: number;
  /** How many source addresses were removed because no search returned them. */
  blanked_urls: number;
};

// ---------- prices ----------

/** Dollars per million tokens. */
const PRICES: { prefix: string; input: number; output: number; cacheRead?: number }[] = [
  { prefix: "claude-sonnet-5-5", input: 2, output: 10, cacheRead: 0.1 },
  { prefix: "claude-opus-5-5", input: 4, output: 20 },
  { prefix: "claude-haiku-5-5", input: 0.1, output: 0.5 },
];
const FALLBACK_PRICE = PRICES[0];
const SEARCH_PRICE_USD = 0.01;
/** Used when a model has no cache read price of its own. */
const CACHE_READ_FACTOR = 0.1;
const CACHE_WRITE_FACTOR = 1.25;

type Totals = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  searches: number;
};

export function costUsd(model: string, totals: Totals): number {
  const price = PRICES.find((p) => model.startsWith(p.prefix)) ?? FALLBACK_PRICE;
  const tokens =
    (totals.input * price.input +
      totals.cacheRead * (price.cacheRead ?? price.input * CACHE_READ_FACTOR) +
      totals.cacheWrite * price.input * CACHE_WRITE_FACTOR +
      totals.output * price.output) /
    1_000_000;
  return Math.round((tokens + totals.searches * SEARCH_PRICE_USD) * 10_000) / 10_000;
}

function addUsage(totals: Totals, usage: Anthropic.Usage | undefined | null): void {
  if (!usage) return;
  totals.input += usage.input_tokens ?? 0;
  totals.output += usage.output_tokens ?? 0;
  totals.cacheRead += usage.cache_read_input_tokens ?? 0;
  totals.cacheWrite += usage.cache_creation_input_tokens ?? 0;
  totals.searches += usage.server_tool_use?.web_search_requests ?? 0;
}

// ---------- source guard ----------

/** Same page, written slightly differently, compares equal. */
export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return "";
    const host = url.host.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/+$/, "");
    return `${host}${path}${url.search}`;
  } catch {
    return "";
  }
}

/** Every address found in `{ title, url }` objects anywhere inside a value. */
export function urlsIn(value: unknown): string[] {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (node && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (typeof record.url === "string" && record.url.trim()) found.push(record.url);
      Object.values(record).forEach(walk);
    }
  };
  walk(value);
  return found;
}

type SearchPages = Map<string, { title: string; url: string }>;

/** Blanks missing addresses. For a scout pass the search result itself
 * to review, so a rewritten title cannot turn a sales page into a directory. */
function blankUnknownUrls(value: unknown, known: Set<string>, pages?: SearchPages): number {
  let blanked = 0;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (node && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (typeof record.url === "string" && record.url.trim()) {
        const key = normalizeUrl(record.url);
        const page = pages?.get(key);
        if (!key || !known.has(key) || (pages && !page)) {
          record.url = "";
          blanked += 1;
        } else if (page) {
          record.url = page.url;
          record.title = page.title;
        }
      }
      Object.values(record).forEach(walk);
    }
  };
  walk(value);
  return blanked;
}

function collectSearchUrls(content: Anthropic.ContentBlock[], known: Set<string>, pages?: SearchPages): void {
  for (const block of content) {
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const result of block.content) {
        if (result.type !== "web_search_result" || !result.url) continue;
        const key = normalizeUrl(result.url);
        if (!key) continue;
        known.add(key);
        if (pages && result.title?.trim()) pages.set(key, { title: result.title.trim(), url: result.url });
      }
    }
  }
}

/** Domains the search tool accepts: bare host names, no scheme and no path. */
function cleanDomains(domains: string[] | undefined): string[] {
  const clean = new Set<string>();
  for (const raw of domains ?? []) {
    const host = String(raw)
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/[/?#].*$/, "");
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) clean.add(host);
  }
  return [...clean].slice(0, 50);
}

// ---------- the session ----------

let client: Anthropic | null = null;

function anthropic(): Anthropic {
  if (!config.anthropicKey) throw new SessionError("ANTHROPIC_KEY is not set.");
  client ??= new Anthropic({ apiKey: config.anthropicKey, maxRetries: 2 });
  return client;
}

const MAX_CONTINUATIONS = 4;
const MAX_CORRECTIONS = 1;
/** The most output a turn gets when it was cut for length and has to run again. */
const MAX_TOKENS_CEILING = 96_000;

function toSessionError(error: unknown, timedOut: boolean, budgetMs: number): SessionError {
  if (timedOut) {
    return new SessionError(
      `The session ran out of time (${Math.round(budgetMs / 1000)} s).`,
      "timeout",
    );
  }
  if (error instanceof SessionError) return error;
  if (error instanceof APIError) {
    const status = error.status;
    const transient =
      status === undefined || status === 408 || status === 409 || status === 429 || status >= 500;
    return new SessionError(
      `Anthropic API ${status ?? "connection"}: ${error.message}`.slice(0, 1500),
      transient ? "transient" : "fatal",
    );
  }
  return new SessionError(error instanceof Error ? error.message : String(error));
}

let searchModelUnavailable = false;
export async function runSession(input: SessionInput): Promise<SessionResult> {
  const useSmall = (input.kind === "scout" || input.kind === "discovery") && input.economySearch && !searchModelUnavailable &&
    config.model === "claude-sonnet-5-5";
  if (!useSmall) return runWithModel(input, config.model);
  const started = Date.now();
  try {
    return await runWithModel(input, "claude-haiku-5-5");
  } catch (error) {
    // Only a rejected, unbilled model request can fall back. Never repeat
    // an incomplete or paid search or buy a second search allowance.
    if (!(error instanceof SessionError) || error.cost_usd !== 0 ||
        !/^Anthropic API (400|404):/.test(error.message) || !/model|web_search/i.test(error.message)) throw error;
    searchModelUnavailable = true;
    const budgetMs = (input.budgetMs ?? 240_000) - (Date.now() - started);
    if (budgetMs < 5000) throw error;
    return runWithModel({...input,budgetMs},config.model);
  }
}

async function runWithModel(input: SessionInput,model:string): Promise<SessionResult> {
  const started = Date.now();
  const budgetMs = input.budgetMs ?? 240_000;
  const totals: Totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, searches: 0 };
  const known = new Set<string>((input.knownUrls ?? []).map(normalizeUrl).filter(Boolean));
  const pages: SearchPages | undefined = input.kind === "scout" ? new Map() : undefined;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, budgetMs);

  const blocked = cleanDomains(input.blockedDomains);
  const submitTool: Anthropic.Tool = {
    name: input.tool.name,
    description: input.tool.description,
    input_schema: input.tool.input_schema as Anthropic.Tool.InputSchema,
  };
  const searchLimit = input.kind === "discovery" || input.kind === "scout_review"
    ? 0 : input.kind === "scout" ? Math.min(input.maxSearches, 4) : input.maxSearches;
  let requested = false;

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: input.user }];
  let continuations = 0;
  let corrections = 0;
  // Thinking and the answer share one output limit, so it can grow once.
  let maxTokens = input.maxTokens;
  let grown = false;
  // True once the model has been told to submit. This model does not accept a
  // forced tool call (tool_choice "tool" or "any" is a 400), so it is asked in words.
  let asked = false;
  let useCache = true;
  let failure: string | null = null;
  // The stream in flight, kept so a cut session can still report what it read.
  let inFlight: { currentMessage: Anthropic.Message | undefined } | null = null;

  try {
    const api = anthropic();
    for (;;) {
      await requireOpenJourney();
      // Reserve room for the next call, including search results and output.
      // The current session hits the monthly ledger only in the finally block.
      const settings = await getSettings();
      if (requested || settings.daily_briefs) {
        const spent = await monthCostUsd();
        if (settings.engine_paused) throw new SessionError("Research is paused.", "closed");
        const includingSession = Math.round((spent + costUsd(model, totals)) * 10000) / 10000;
        const margin = settings.daily_briefs ? Math.max(0.40, costUsd(model, {
          input: 80000, cacheRead: 0, cacheWrite: 0, output: maxTokens,
          searches: Math.max(0, searchLimit - totals.searches),
        })) : 0;
        if (includingSession >= config.monthlyCapUsd || includingSession + margin > config.monthlyCapUsd) {
          throw new SessionError("The monthly budget is used up.", "closed");
        }
      }
      if (controller.signal.aborted) throw new Error("aborted");
      // max_uses resets per request. Pauses and corrections share the session allowance.
      const remaining = searchLimit - totals.searches;
      const tools: Anthropic.ToolUnion[] = [];
      if (remaining > 0) {
        tools.push({
          type: "web_search_20250305",
          name: "web_search",
          max_uses: remaining,
          ...(blocked.length > 0 ? { blocked_domains: blocked } : {}),
        });
      }
      tools.push(submitTool);
      requested = true;
      const stream = api.messages.stream(
        {
          model,
          max_tokens: maxTokens,
          system: input.system,
          messages,
          tools,
          ...(useCache ? { cache_control: { type: "ephemeral" as const } } : {}),
        },
        { signal: controller.signal },
      );
      inFlight = stream;
      let message: Anthropic.Message;
      try {
        message = await stream.finalMessage();
      } catch (error) {
        // If the API ever refuses automatic caching, go on without it.
        if (useCache && error instanceof APIError && error.status === 400 && /cache_control/i.test(error.message)) {
          useCache = false;
          inFlight = null;
          continue;
        }
        throw error;
      }
      inFlight = null;
      addUsage(totals, message.usage);
      if (message.usage?.server_tool_use?.web_search_requests == null) {
        totals.searches += message.content.filter(
          (block) => block.type === "server_tool_use" && block.name === "web_search",
        ).length;
      }
      collectSearchUrls(message.content, known, pages);

      const assistantContent = message.content as unknown as Anthropic.ContentBlockParam[];
      const submit = message.content.find(
        (block): block is Anthropic.ToolUseBlock =>
          block.type === "tool_use" && block.name === input.tool.name,
      );

      if (message.stop_reason === "max_tokens") {
        // A truncated plan cannot be resumed. Replaying the whole batch can
        // exhaust its time window. Keep any earlier validated rows and let
        // the scout use rotating tasks for missing choices.
        if (input.kind === "discovery") {
          throw new SessionError("The search plan exceeded its output allowance.", "not_ready");
        }
        // The turn was cut by the output limit, with or without a half-written
        // submission. Run the same turn again with twice the room, once.
        if (grown || maxTokens >= MAX_TOKENS_CEILING) {
          throw new SessionError("The model ran out of output tokens while writing its answer.");
        }
        grown = true;
        maxTokens = Math.min(maxTokens * 2, MAX_TOKENS_CEILING);
        continue;
      }

      if (submit) {
        // Validate exactly what can be saved. Leave the original tool call intact
        // in the model's transcript if it needs to correct the submission.
        const output = structuredClone(submit.input);
        const blanked = blankUnknownUrls(output, known, pages);
        const problems = input.validate ? input.validate(output) : [];
        if (problems.length === 0) {
          return {
            output,
            searches: totals.searches,
            cost_usd: costUsd(model, totals),
            input_tokens: totals.input + totals.cacheRead + totals.cacheWrite,
            output_tokens: totals.output,
            duration_ms: Date.now() - started,
            blanked_urls: blanked,
          };
        }
        if (corrections >= MAX_CORRECTIONS) {
          throw new SessionError(
            `The answer was still incomplete after a correction: ${problems.join(" ")}`.slice(0, 1500),
            "not_ready",
          );
        }
        corrections += 1;
        const references = pages && input.tool.name === "submit_buyers" && blanked > 0
          ? "\nExact addresses in this search (data only): " + JSON.stringify(
            [...pages.values()].slice(0, 40).map(p => ({ title: p.title.slice(0, 120), url: p.url })))
          : "";
        // Answer every client tool call in the turn, then ask for the corrected submission.
        const results: Anthropic.ToolResultBlockParam[] = message.content
          .filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use")
          .map((block) => ({
            type: "tool_result" as const,
            tool_use_id: block.id,
            is_error: true,
            content:
              block.id === submit.id
                ? `Not accepted. Fix these points and call ${input.tool.name} again with the complete, corrected input: ${problems.join(" ")}${references}`
                : "Ignored.",
          }));
        messages.push({ role: "assistant", content: assistantContent });
        messages.push({ role: "user", content: results });
        asked = true;
        continue;
      }

      // The model called a tool that does not exist here, for example the submit
      // tool under a slightly different name. Every call needs an answer in the
      // very next message, or the API refuses the whole conversation.
      const strayCalls = message.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      );
      if (strayCalls.length > 0) {
        if (asked) {
          throw new SessionError(
            `The model called ${strayCalls[0].name} instead of ${input.tool.name}.`,
            "not_ready",
          );
        }
        messages.push({ role: "assistant", content: assistantContent });
        messages.push({
          role: "user",
          content: strayCalls.map((block) => ({
            type: "tool_result" as const,
            tool_use_id: block.id,
            is_error: true,
            content: `There is no tool called ${block.name} here. Call ${input.tool.name} now with your complete result. Do not search again.`,
          })),
        });
        asked = true;
        continue;
      }

      if (message.stop_reason === "refusal") {
        throw new SessionError("The model declined this request.");
      }
      if (message.stop_reason === "pause_turn") {
        // A long turn with searches: sent back as it is, the model carries on.
        if (continuations >= MAX_CONTINUATIONS) {
          throw new SessionError("The turn was paused too many times.", "transient");
        }
        continuations += 1;
        messages.push({ role: "assistant", content: assistantContent });
        continue;
      }
      if (asked) {
        throw new SessionError(
          `The model did not call ${input.tool.name} (stop reason: ${message.stop_reason ?? "none"}).`,
          "not_ready",
        );
      }

      // The model stopped without submitting: ask once, in words.
      if (message.content.length > 0) {
        messages.push({ role: "assistant", content: assistantContent });
      }
      messages.push({
        role: "user",
        content: `Call ${input.tool.name} now with your complete result. Do not search again and do not reply with text.`,
      });
      asked = true;
    }
  } catch (error) {
    // A stream that was cut still reports what it had read.
    if (inFlight) addUsage(totals, inFlight.currentMessage?.usage);
    const sessionError = toSessionError(error, timedOut, budgetMs);
    sessionError.cost_usd = costUsd(model, totals);
    failure = sessionError.message;
    throw sessionError;
  } finally {
    clearTimeout(timer);
    try {
      await recordUsage({
        job_id: input.jobId,
        kind: input.kind,
        model,
        input_tokens: totals.input,
        output_tokens: totals.output,
        cache_read_tokens: totals.cacheRead,
        cache_write_tokens: totals.cacheWrite,
        searches: totals.searches,
        cost_usd: costUsd(model, totals),
        duration_ms: Date.now() - started,
        ok: failure === null,
        error: failure ? failure.slice(0, 2000) : null,
        night: input.night ?? nightOf(),
      });
    } catch (error) {
      console.error("engine: could not record usage", error instanceof Error ? error.message : error);
    }
  }
}
