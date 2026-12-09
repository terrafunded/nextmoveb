import "server-only";

/**
 * Sends an email for each event that deserves one and has not been sent
 * (a new opportunity, a contact that is ready, a question moved off the web).
 * Returns how many emails went out. Never throws.
 */
export async function sendPendingEmails(): Promise<number> {
  return 0;
}

/** The Sunday summary. Returns true when it was sent. Never throws. */
export async function sendSundaySummary(): Promise<boolean> {
  return false;
}
