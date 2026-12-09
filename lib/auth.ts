import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, must } from "./supabase";
import { config } from "./config";
import type { Member } from "./types";

const COOKIE = "nm_session";
const SESSION_DAYS = 60;
export const LINK_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const MEMBER_COLUMNS = "id, email, name, role, receives_email, created_at";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** The signed-in member, or null. Cached for the length of one request. */
export const getMember = cache(async (): Promise<Member | null> => {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;

  const session = must(
    await db()
      .from("nm_sessions")
      .select("id, member_id, expires_at, last_seen_at")
      .eq("token_hash", hashToken(token))
      .maybeSingle(),
    "read session",
  );
  if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;

  const member = must(
    await db().from("nm_members").select(MEMBER_COLUMNS).eq("id", session.member_id).maybeSingle(),
    "read member",
  );
  if (!member) return null;

  // Touch the session at most once an hour.
  if (Date.now() - new Date(session.last_seen_at).getTime() > 60 * 60 * 1000) {
    await db()
      .from("nm_sessions")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", session.id);
  }
  return member as Member;
});

/** For pages and server actions: the member, or a redirect to the login page. */
export async function requireMember(): Promise<Member> {
  const member = await getMember();
  if (!member) redirect("/login");
  return member;
}

export async function requireAdmin(): Promise<Member> {
  const member = await requireMember();
  if (member.role !== "admin") redirect("/opportunities");
  return member;
}

// ---------- access links ----------

export function accessLinkUrl(token: string): string {
  return `${config.appUrl}/enter/${token}`;
}

/** Creates a link for a member. The token is returned once and only its hash is stored. */
export async function createAccessLink(memberId: string): Promise<string> {
  const token = newToken();
  must(
    await db()
      .from("nm_access_links")
      .insert({
        member_id: memberId,
        token_hash: hashToken(token),
        expires_at: new Date(Date.now() + LINK_DAYS * DAY_MS).toISOString(),
      }),
    "create access link",
  );
  return token;
}

/** Who a link belongs to, if it is still valid. Does not sign anyone in. */
export async function peekAccessLink(token: string): Promise<Member | null> {
  const link = must(
    await db()
      .from("nm_access_links")
      .select("id, member_id, expires_at, revoked_at")
      .eq("token_hash", hashToken(token))
      .maybeSingle(),
    "read access link",
  );
  if (!link || link.revoked_at || new Date(link.expires_at).getTime() < Date.now()) return null;
  const member = must(
    await db().from("nm_members").select(MEMBER_COLUMNS).eq("id", link.member_id).maybeSingle(),
    "read member",
  );
  return (member as Member | null) ?? null;
}

/** Signs in with a link. Call from a server action or a route handler (it sets a cookie). */
export async function signInWithLink(token: string): Promise<Member | null> {
  const member = await peekAccessLink(token);
  if (!member) return null;

  await db()
    .from("nm_access_links")
    .update({ last_used_at: new Date().toISOString() })
    .eq("token_hash", hashToken(token));

  const sessionToken = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * DAY_MS);
  must(
    await db().from("nm_sessions").insert({
      member_id: member.id,
      token_hash: hashToken(sessionToken),
      expires_at: expires.toISOString(),
    }),
    "create session",
  );

  const jar = await cookies();
  jar.set(COOKIE, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
  return member;
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    await db().from("nm_sessions").delete().eq("token_hash", hashToken(token));
  }
  jar.delete(COOKIE);
}

// ---------- members (admin) ----------

export async function listMembers(): Promise<Member[]> {
  const rows = must(
    await db().from("nm_members").select(MEMBER_COLUMNS).order("created_at", { ascending: true }),
    "list members",
  );
  return (rows ?? []) as Member[];
}

export async function findMemberByEmail(email: string): Promise<Member | null> {
  const row = must(
    await db()
      .from("nm_members")
      .select(MEMBER_COLUMNS)
      .eq("email", email.trim().toLowerCase())
      .maybeSingle(),
    "find member",
  );
  return (row as Member | null) ?? null;
}

export async function addMember(input: {
  email: string;
  name: string;
  role: "admin" | "member";
}): Promise<Member> {
  const row = must(
    await db()
      .from("nm_members")
      .insert({
        email: input.email.trim().toLowerCase(),
        name: input.name.trim(),
        role: input.role,
        receives_email: input.role === "member",
      })
      .select(MEMBER_COLUMNS)
      .single(),
    "add member",
  );
  return row as Member;
}

export async function setMemberEmails(memberId: string, receives: boolean): Promise<void> {
  must(
    await db().from("nm_members").update({ receives_email: receives }).eq("id", memberId),
    "update member",
  );
}

/** Removes a member and, through the foreign keys, their links and sessions. */
export async function removeMember(memberId: string): Promise<void> {
  must(await db().from("nm_members").delete().eq("id", memberId), "remove member");
}
