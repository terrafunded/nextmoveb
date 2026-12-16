import "server-only";
import { config } from "@/lib/config";
import { recordUsage } from "@/lib/db";
import { requireOpenJourney, SessionError } from "./anthropic";

/**
 * Makes the photograph of an opportunity with the image API. One request, one
 * picture. Every request is recorded in nm_usage with what it cost.
 */

const ENDPOINT = "https://api.openai.com/v1/images/generations";
/** Used once when the account does not have the configured model. */
const FALLBACK_MODEL = "gpt-image-2";
/** Wide, to sit across the top of a card. The plain size is asked for when this one is refused. */
const SIZE = "1792x1024";
const PLAIN_SIZE = "1536x1024";
/** A picture can take a couple of minutes. */
const MAX_WAIT_MS = 240_000;
/** Dollars per million tokens. An estimate from the price page: the invoice is the provider's. */
const PRICE = { input: 5, output: 30 };

/** How every picture should look, whatever it shows. */
const LOOK = [
  "A real photograph, not an illustration, a render or a collage.",
  "Documentary style, as if taken by a photographer who spent the day there: natural light, a full frame camera with a 35mm lens, true colors, a little depth of field.",
  "Wide frame. Keep what matters in the middle of the picture, because it is cropped to a wide strip on a large screen and to a near square on a phone.",
  "No text of any kind in the picture: no words, letters, numbers, signs, logos, brand names, watermarks or captions.",
].join(" ");

export function photographPrompt(scene: string): string {
  return `${scene.trim()}\n\n${LOOK}`;
}

type ApiBody = {
  data?: { b64_json?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string; code?: string | null; type?: string };
};

async function ask(
  model: string,
  size: string,
  prompt: string,
  signal: AbortSignal,
): Promise<{ status: number; body: ApiBody }> {
  await requireOpenJourney();
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      size,
      quality: "high",
      output_format: "jpeg",
      output_compression: 88,
      n: 1,
    }),
    signal,
  });
  let body: ApiBody = {};
  try {
    body = (await response.json()) as ApiBody;
  } catch {
    // An empty or broken answer is handled by the status below.
  }
  return { status: response.status, body };
}

/** A size the model does not take is worth a second request with the plain one. */
function sizeRefused(status: number, body: ApiBody): boolean {
  return status === 400 && (body.error?.message ?? "").toLowerCase().includes("size");
}

/** A missing model is worth a second request with another model. */
function modelMissing(status: number, body: ApiBody): boolean {
  if (status === 404) return true;
  const code = body.error?.code ?? "";
  const message = (body.error?.message ?? "").toLowerCase();
  return status === 400 && (code === "model_not_found" || (message.includes("model") && message.includes("not")));
}

function failure(status: number, body: ApiBody): SessionError {
  const code = body.error?.code ?? "";
  const said = (body.error?.message ?? "").replace(/\s+/g, " ").slice(0, 300);
  if (status === 401) return new SessionError("The image key was not accepted. Check OPENAI_API_KEY.");
  if (code === "insufficient_quota") {
    return new SessionError("The image account has no credit left. Add credit and try again.");
  }
  if (status === 429 || status >= 500) {
    return new SessionError(`The image service is busy (${status}). ${said}`, "transient");
  }
  return new SessionError(`The image service refused the request (${status}). ${said}`);
}

export type Photograph = { bytes: Buffer; model: string; cost_usd: number };

export async function makePhotograph(input: {
  scene: string;
  jobId: string | null;
  night: string | null;
  budgetMs: number;
}): Promise<Photograph> {
  if (!config.openaiKey) throw new SessionError("The image key is not set.");
  const prompt = photographPrompt(input.scene);
  const startedAt = Date.now();
  const wait = Math.max(Math.min(input.budgetMs, MAX_WAIT_MS), 30_000);
  let model = config.imageModel;
  let cost = 0;
  let tokens = { input: 0, output: 0 };

  const record = async (ok: boolean, error: string | null) => {
    try {
      await recordUsage({
        job_id: input.jobId,
        kind: "cover_image",
        model,
        input_tokens: tokens.input,
        output_tokens: tokens.output,
        cache_read_tokens: 0,
        cache_write_tokens: 0,
        searches: 0,
        cost_usd: cost,
        duration_ms: Date.now() - startedAt,
        ok,
        error,
        night: input.night,
      });
    } catch (writeError) {
      console.error("engine: could not record an image request", writeError);
    }
  };

  try {
    const left = () => AbortSignal.timeout(Math.max(wait - (Date.now() - startedAt), 30_000));
    let size = SIZE;
    let answer = await ask(model, size, prompt, left());
    if (answer.status !== 200 && modelMissing(answer.status, answer.body) && model !== FALLBACK_MODEL) {
      model = FALLBACK_MODEL;
      answer = await ask(model, size, prompt, left());
    }
    if (answer.status !== 200 && sizeRefused(answer.status, answer.body)) {
      size = PLAIN_SIZE;
      answer = await ask(model, size, prompt, left());
    }
    if (answer.status !== 200) throw failure(answer.status, answer.body);

    const encoded = answer.body.data?.[0]?.b64_json;
    if (!encoded) throw new SessionError("The image service answered without a picture.", "transient");
    tokens = {
      input: answer.body.usage?.input_tokens ?? 0,
      output: answer.body.usage?.output_tokens ?? 0,
    };
    cost = (tokens.input * PRICE.input + tokens.output * PRICE.output) / 1_000_000;
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length < 10_000) throw new SessionError("The picture came back empty.", "transient");
    await record(true, null);
    return { bytes, model, cost_usd: cost };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    const wrapped =
      error instanceof SessionError
        ? error
        : timedOut
          ? new SessionError("The picture took too long to make.", "timeout")
          : new SessionError(
              `The image request failed: ${error instanceof Error ? error.message : String(error)}`,
              "transient",
            );
    await record(false, wrapped.message.slice(0, 500));
    throw wrapped;
  }
}
