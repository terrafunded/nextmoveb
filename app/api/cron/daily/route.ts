import { sendDailyEmail } from "@/lib/email/daily";
import { syncIdeas } from "@/lib/engine/supply";
import { isAuthorized } from "@/lib/engine/token";

export const maxDuration = 60;

/** Sends the daily email: one thing to do, and the day of the 90. Once a day. */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await syncIdeas();
  } catch (error) {
    console.error("daily delivery check failed",error instanceof Error ? error.message : error);
  }
  return Response.json(await sendDailyEmail());
}
