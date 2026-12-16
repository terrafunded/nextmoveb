"use server";

import { redirect } from "next/navigation";
import { signInWithLink, signInWithPin, signOut } from "@/lib/auth";

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/login");
}

/** The PIN travels only in the form body. Never put it in a redirect or log. */
export async function pinAction(formData: FormData): Promise<void> {
  const value = formData.get("pin");
  const result = await signInWithPin(typeof value === "string" ? value : "")
    .catch(() => "unavailable" as const);
  if (result === "ok") redirect("/opportunities");
  redirect(`/login?error=${result}`);
}

/** Sign in from the page an access link opens. */
export async function enterAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const member = token ? await signInWithLink(token) : null;
  if (!member) redirect("/login?link=expired");
  redirect("/opportunities");
}
