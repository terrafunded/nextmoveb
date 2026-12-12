import { sendDailyEmail } from "@/lib/email/daily";
import { isAuthorized } from "@/lib/engine/token";

export const maxDuration = 60;

/** Sends the daily email: one thing to do, and the day of the 90. Once a day. */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json(await sendDailyEmail());
}
