import { after } from "next/server";
import { isAuthorized } from "@/lib/engine/token";
import { runWorker } from "@/lib/engine/worker";

// Keep in step with MAX_DURATION_S in lib/engine/worker.ts.
export const maxDuration = 300;

/**
 * Runs jobs from the queue. The host's cron calls it every few minutes and waits
 * for the summary. The engine calls it with `?detach=1` to start work right away:
 * then the answer comes back at once and the work goes on after it.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const startedAt = Date.now();

  if (new URL(request.url).searchParams.get("detach") === "1") {
    after(async () => {
      try {
        await runWorker(startedAt);
      } catch (error) {
        console.error("engine: worker failed", error instanceof Error ? error.message : error);
      }
    });
    return Response.json({ started: true }, { status: 202 });
  }

  try {
    return Response.json(await runWorker(startedAt));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("engine: worker failed", message);
    return Response.json({ error: message }, { status: 500 });
  }
}
