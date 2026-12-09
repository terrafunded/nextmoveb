"use server";

import { redirect } from "next/navigation";
import { signInWithLink, signInWithPassword, signOut } from "@/lib/auth";

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/login");
}

/** Sign in with a user name and a password. */
export async function signInAction(formData: FormData): Promise<void> {
  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  const result = await signInWithPassword(username, password);
  if (result.ok) redirect("/opportunities");
  if (result.reason === "locked") redirect(`/login?error=locked&minutes=${result.minutes}`);
  redirect("/login?error=invalid");
}

/** Sign in from the page an access link opens. */
export async function enterAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const member = token ? await signInWithLink(token) : null;
  if (!member) redirect("/login?link=expired");
  redirect("/opportunities");
}
