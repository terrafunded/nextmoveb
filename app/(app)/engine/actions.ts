"use server";

import { revalidatePath } from "next/cache";
import {
  accessLinkUrl,
  addMember,
  createAccessLink,
  findMemberByEmail,
  listMembers,
  removeMember,
  requireAdmin,
  requireMember,
  setMemberEmails,
} from "@/lib/auth";
import { getSettings, setSetting } from "@/lib/db";
import { kickWorker, researchOwnLead, startResearch } from "@/lib/engine";
import type { LinkState, NoteState } from "./state";

const MAX_BLOCKED = 50;

function text(formData: FormData, key: string, max = 300): string {
  return String(formData.get(key) ?? "")
    .trim()
    .slice(0, max);
}

function logged(what: string, error: unknown): void {
  console.error(what, error instanceof Error ? error.message : error);
}

// ---------- research controls ----------

/** "Run a round now". The note comes from the engine and says what it did or why not. */
export async function runNowAction(): Promise<NoteState> {
  await requireMember();
  try {
    const result = await startResearch("manual");
    revalidatePath("/", "layout");
    return { note: result.note };
  } catch (error) {
    logged("run now failed", error);
    return { error: "The round could not start. Try again in a moment." };
  }
}

/** "Pause research" and "Resume research". Field: paused ("true" | "false"). */
export async function setPausedAction(formData: FormData): Promise<void> {
  await requireMember();
  await setSetting("engine_paused", text(formData, "paused") === "true");
  revalidatePath("/", "layout");
}

// ---------- blocked sources ----------

/** "https://www.Example.com/path" → "example.com". Null when it is not a domain. */
function toDomain(raw: string): string | null {
  const host = raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .replace(/^[^@/]*@/, "")
    .split(/[/?#\s]/)[0]
    .replace(/:\d+$/, "")
    .replace(/^www\./, "")
    .replace(/\.$/, "");
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ? host : null;
}

/** Field: domain. */
export async function addBlockedDomainAction(
  _prev: NoteState,
  formData: FormData,
): Promise<NoteState> {
  await requireMember();
  const typed = text(formData, "domain");
  const domain = toDomain(typed);
  if (!domain) return { error: "Write a site address such as example.com.", value: typed };
  try {
    const { blocked_domains } = await getSettings();
    if (blocked_domains.includes(domain)) return { note: `${domain} was already blocked.` };
    if (blocked_domains.length >= MAX_BLOCKED) {
      return {
        error: `The list holds up to ${MAX_BLOCKED} sites. Remove one first.`,
        value: typed,
      };
    }
    await setSetting("blocked_domains", [...blocked_domains, domain]);
    revalidatePath("/engine");
    return { note: `${domain} is blocked from the next search on.` };
  } catch (error) {
    logged("block domain failed", error);
    return { error: "It could not be saved. Try again in a moment.", value: typed };
  }
}

/** Field: domain. */
export async function removeBlockedDomainAction(formData: FormData): Promise<void> {
  await requireMember();
  const domain = text(formData, "domain");
  const { blocked_domains } = await getSettings();
  await setSetting(
    "blocked_domains",
    blocked_domains.filter((d) => d !== domain),
  );
  revalidatePath("/engine");
}

// ---------- your own leads ----------

/** "Research tonight". Field: lead (a link or a description). */
export async function ownLeadAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  await requireMember();
  const lead = text(formData, "lead", 1000);
  if (lead.length < 8) {
    return { error: "Describe the business in a few words, or paste a link.", value: lead };
  }
  try {
    await researchOwnLead(lead);
    await kickWorker();
    revalidatePath("/", "layout");
    return { note: "Queued. It shows up in Opportunities when its dossier is ready." };
  } catch (error) {
    logged("own lead failed", error);
    return { error: "It could not be queued. Try again in a moment.", value: lead };
  }
}

// ---------- access (admin) ----------

/** "New link" for someone already on the list. Field: member_id. */
export async function newLinkAction(_prev: LinkState, formData: FormData): Promise<LinkState> {
  await requireAdmin();
  try {
    const member = (await listMembers()).find((m) => m.id === text(formData, "member_id"));
    if (!member) return { error: "That person is no longer on the list." };
    const token = await createAccessLink(member.id);
    return { url: accessLinkUrl(token), who: member.name || member.email };
  } catch (error) {
    logged("new link failed", error);
    return { error: "The link could not be created. Try again in a moment." };
  }
}

/** "Add a person". Fields: name, email, role (member | admin). Returns their first link. */
export async function addPersonAction(_prev: LinkState, formData: FormData): Promise<LinkState> {
  await requireAdmin();
  const name = text(formData, "name", 120);
  const email = text(formData, "email", 200).toLowerCase();
  const role: "admin" | "member" = text(formData, "role") === "admin" ? "admin" : "member";
  const values = { name, email, role };
  if (!name) return { error: "Write their name.", values };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "That email does not look right.", values };
  }
  try {
    if (await findMemberByEmail(email)) return { error: "That email already has access.", values };
    const member = await addMember({ name, email, role });
    const token = await createAccessLink(member.id);
    revalidatePath("/engine");
    return { url: accessLinkUrl(token), who: member.name || member.email };
  } catch (error) {
    logged("add person failed", error);
    return { error: "The person could not be added. Try again in a moment.", values };
  }
}

/** The "gets email" switch. Fields: member_id, receives ("true" | "false"). */
export async function setMemberEmailsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const memberId = text(formData, "member_id");
  if (!memberId) return;
  await setMemberEmails(memberId, text(formData, "receives") === "true");
  revalidatePath("/engine");
}

/** "Remove". Field: member_id. The signed-in admin cannot remove themselves. */
export async function removeMemberAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  const admin = await requireAdmin();
  const memberId = text(formData, "member_id");
  if (!memberId) return {};
  if (memberId === admin.id) return { error: "You cannot remove yourself." };
  try {
    await removeMember(memberId);
    revalidatePath("/engine");
    return { note: "Removed. Their links and sessions stopped working." };
  } catch (error) {
    logged("remove member failed", error);
    return { error: "The person could not be removed. Try again in a moment." };
  }
}
