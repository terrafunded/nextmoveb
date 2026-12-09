"use server";

import { redirect } from "next/navigation";
import { accessLinkUrl, createAccessLink, findMemberByEmail, signInWithLink, signOut } from "@/lib/auth";
import { emailEnabled } from "@/lib/config";
import { sendEmail } from "@/lib/email/send";

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/login");
}

/** Sign in from the page an access link opens. */
export async function enterAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const member = token ? await signInWithLink(token) : null;
  if (!member) redirect("/login?link=expired");
  redirect("/opportunities");
}

/**
 * Emails a fresh access link. The answer is the same whether or not the address
 * has access, so the form cannot be used to find out who is a member.
 */
export async function requestLinkAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email || !email.includes("@")) redirect("/login?sent=0");
  if (emailEnabled()) {
    const member = await findMemberByEmail(email);
    if (member) {
      const url = accessLinkUrl(await createAccessLink(member.id));
      await sendEmail({
        to: member.email,
        subject: "Your link to Next Move B",
        text: `Open this link to enter Next Move B:\n\n${url}\n\nIt works for 14 days. If you did not ask for it, ignore this email.`,
        html:
          `<p>Open this link to enter Next Move B:</p><p><a href="${url}">${url}</a></p>` +
          `<p>It works for 14 days. If you did not ask for it, ignore this email.</p>`,
      });
    }
  }
  redirect("/login?sent=1");
}
