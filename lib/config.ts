import "server-only";

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Server-side settings. Secrets come from the host's environment, never from the repo. */
export const config = {
  supabaseUrl: process.env.SUPABASE_URL ?? "https://upfhhtnoxqneqwqpbsef.supabase.co",
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  anthropicKey: process.env.ANTHROPIC_KEY ?? process.env.ANTHROPIC_API_KEY ?? "",
  model: process.env.NM_MODEL ?? "claude-sonnet-5-5",
  /** Hard stop for research spending in a calendar month (UTC). */
  monthlyCapUsd: num(process.env.NM_MONTHLY_CAP_USD, 100),
  cronSecret: process.env.CRON_SECRET ?? "",
  resendKey: process.env.RESEND_API_KEY ?? "",
  /** The time zone the member's days are counted in, for the Report page. */
  timezone: process.env.NM_TIMEZONE ?? "America/Los_Angeles",
  /** Makes the photograph of each opportunity. Without it the cards show no picture. */
  openaiKey: process.env.OPENAI_API_KEY ?? "",
  imageModel: process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-2.5-flare",
  emailFrom: process.env.EMAIL_FROM ?? "Next Move B <updates@nextmoveb.com>",
  appUrl: (process.env.APP_URL ?? "https://nextmoveb.com").replace(/\/+$/, ""),
  /** Address the engine calls to start its own worker. It works whatever the state of the custom domain. */
  workerUrl: (process.env.NM_WORKER_URL ?? "https://nextmoveb.vercel.app").replace(/\/+$/, ""),
};

export const emailEnabled = () => config.resendKey.length > 0;
export const imagesEnabled = () => config.openaiKey.length > 0;
