import "server-only";
import { db, must } from "@/lib/supabase";

/**
 * Claims events for one email. Only rows that nobody has emailed yet are taken,
 * so two workers running at the same moment cannot send the same news twice.
 * Returns the ids this caller got.
 */
export async function claimEvents(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = must(
    await db()
      .from("nm_events")
      .update({ emailed_at: new Date().toISOString() })
      .in("id", ids)
      .is("emailed_at", null)
      .select("id"),
    "claim events",
  );
  return (rows ?? []).map((row) => row.id as string);
}

/** Gives claimed events back when the email could not be sent. */
export async function releaseEvents(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  must(
    await db().from("nm_events").update({ emailed_at: null }).in("id", ids),
    "release events",
  );
}
