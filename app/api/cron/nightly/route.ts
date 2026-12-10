import { sendSundaySummary } from "@/lib/email/notify";
import { startResearch } from "@/lib/engine";
import { isAuthorized } from "@/lib/engine/token";

export const maxDuration = 800;

/** Plans the night's research. On Sundays (UTC) it also sends the weekly summary. */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let research: { queued: number; note: string };
  try {
    research = await startResearch("nightly");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("engine: nightly plan failed", message);
    return Response.json({ error: message }, { status: 500 });
  }

  let summary_sent = false;
  if (new Date().getUTCDay() === 0) {
    try {
      summary_sent = await sendSundaySummary();
    } catch (error) {
      console.error("engine: Sunday summary failed", error instanceof Error ? error.message : error);
    }
  }
  return Response.json({ ...research, summary_sent });
}
