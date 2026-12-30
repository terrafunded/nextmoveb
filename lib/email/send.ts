import "server-only";
import { config, emailEnabled } from "@/lib/config";

export type OutgoingEmail = {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
};

/** Sends through Resend. Returns false, without throwing, when email is off or fails. */
export async function sendEmail(email: OutgoingEmail): Promise<boolean> {
  if (!emailEnabled()) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.resendKey}`,
        "content-type": "application/json",
        ...(email.idempotencyKey ? { "Idempotency-Key": email.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: Array.isArray(email.to) ? email.to : [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      console.error("email failed", response.status, (await response.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (error) {
    console.error("email failed", error instanceof Error ? error.message : error);
    return false;
  }
}
