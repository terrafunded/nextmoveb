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
  setMemberEmail,
  setMemberEmails,
} from "@/lib/auth";
import {
  clearAllReactions,
  getSettings,
  saveJourney,
  savePortrait,
  setSetting,
} from "@/lib/db";
import { JourneySchema, PortraitSchema } from "@/lib/types";
import { emailEnabled, imagesEnabled } from "@/lib/config";
import { sendDailyEmail } from "@/lib/email/daily";
import {
  kickWorker,
  requestMissingCovers,
  requestNewCover,
  researchOwnLead,
  startResearch,
} from "@/lib/engine";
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

/** Only enable delivery for the address shown when the admin used the switch. */
export async function setMemberEmailsAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  await requireAdmin();
  const memberId = text(formData, "member_id");
  const email = text(formData, "email");
  const receives = text(formData, "receives");
  if (!memberId || (receives !== "true" && receives !== "false")) return { error: "Check this member." };
  if (receives === "true" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Save a valid email address first." };
  }
  try {
    await setMemberEmails(memberId, receives === "true", email);
    revalidatePath("/engine");
    return {};
  } catch (error) {
    logged("change email preference failed", error);
    return { error: "Could not save. Refresh and try again." };
  }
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

/** First address and opt-in are saved together. Editing preserves the current preference. */
export async function setMemberEmailAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  await requireAdmin();
  const memberId = text(formData, "member_id");
  const email = text(formData, "email", 201).toLowerCase();
  if (!memberId) return { error: "Check this member." };
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "That email does not look right.", value: email };
  }
  try {
    const other = await findMemberByEmail(email);
    if (other && other.id !== memberId) return { error: "Someone else already uses that email.", value: email };
    await setMemberEmail(memberId, email, text(formData, "enable") === "true");
    revalidatePath("/engine");
    return { note: "Email saved." };
  } catch (error) {
    logged("set member email failed", error);
    return { error: "It could not be saved. Try again in a moment.", value: email };
  }
}

// ---------- out of scope (admin) ----------

const MAX_OUT_OF_SCOPE = 12;

/** Adds a kind of business the engine never brings on its own. Field: item. */
export async function addOutOfScopeAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  await requireAdmin();
  const item = text(formData, "item", 200);
  if (item.length < 4) return { error: "Describe it in a few words.", value: item };
  try {
    const { never_propose } = await getSettings();
    const current = Array.isArray(never_propose) ? never_propose : [];
    if (current.some((entry) => entry.toLowerCase() === item.toLowerCase())) {
      return { note: "That one was already on the list." };
    }
    if (current.length >= MAX_OUT_OF_SCOPE) {
      return { error: `The list holds up to ${MAX_OUT_OF_SCOPE}. Remove one first.`, value: item };
    }
    await setSetting("never_propose", [...current, item]);
    revalidatePath("/engine");
    return { note: "Added. It applies from the next search on." };
  } catch (error) {
    logged("add out of scope failed", error);
    return { error: "It could not be saved. Try again in a moment.", value: item };
  }
}

/** Field: item. */
export async function removeOutOfScopeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const item = text(formData, "item", 200);
  const { never_propose } = await getSettings();
  const current = Array.isArray(never_propose) ? never_propose : [];
  await setSetting(
    "never_propose",
    current.filter((entry) => entry !== item),
  );
  revalidatePath("/engine");
}

// ---------- rehearsal (admin) ----------

/**
 * "Clear the rehearsal": stops the clock and undoes every reaction, so the
 * member starts clean. Field: confirm, which must read CLEAR.
 */
export async function clearRehearsalAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  await requireAdmin();
  if (text(formData, "confirm").toUpperCase() !== "CLEAR") {
    return { error: "Type CLEAR to confirm." };
  }
  try {
    await clearAllReactions();
    await saveJourney(JourneySchema.parse({}));
    await savePortrait(PortraitSchema.parse({}));
    revalidatePath("/", "layout");
    return { note: "Cleared. The clock is stopped and nothing has been reacted to." };
  } catch (error) {
    logged("clear rehearsal failed", error);
    return { error: "It could not be cleared. Try again in a moment." };
  }
}

// ---------- email (admin) ----------

/** "Send me today's email": a preview to the admin's own address. Nobody else gets it. */
export async function previewDailyEmailAction(): Promise<NoteState> {
  const admin = await requireAdmin();
  if (!emailEnabled()) return { error: "Email is not connected yet." };
  if (!admin.email.includes("@")) return { error: "Your own account has no email address." };
  const result = await sendDailyEmail({ previewTo: admin.email });
  return result.sent > 0
    ? { note: `Sent to ${admin.email}. ${result.note}` }
    : { error: result.note };
}

// ---------- pictures (admin) ----------

/** Names and photographs for every opportunity on screen that lacks one. */
export async function makeMissingCoversAction(): Promise<NoteState> {
  await requireAdmin();
  try {
    const queued = await requestMissingCovers();
    revalidatePath("/engine");
    if (queued === 0) return { note: "Nothing is missing, or it is already being made." };
    return {
      note: imagesEnabled()
        ? `Making ${queued}. Each takes a minute or two and shows up on its own.`
        : `Naming ${queued}. The pictures wait for the image key.`,
    };
  } catch (error) {
    logged("make missing covers failed", error);
    return { error: "That could not be started. Try again." };
  }
}

/** Another photograph for one opportunity. The one it has stays until the new one is ready. */
export async function newCoverAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  await requireAdmin();
  const id = text(formData, "id", 60);
  if (!id) return { error: "That opportunity was not found." };
  if (!imagesEnabled()) return { error: "The image key is not set on the host." };
  try {
    const queued = await requestNewCover(id);
    revalidatePath("/engine");
    return { note: queued ? "On its way. It takes a minute or two." : "One is already being made." };
  } catch (error) {
    logged("new cover failed", error);
    return { error: "That could not be started. Try again." };
  }
}

/** Who stands in a photograph when someone is in it. Used from the next picture on. */
export async function setPicturePersonAction(_prev: NoteState, formData: FormData): Promise<NoteState> {
  await requireAdmin();
  const value = text(formData, "person", 160);
  try {
    await setSetting("picture_person", value);
    revalidatePath("/engine");
    return { note: value ? "Saved. The next pictures use it." : "Cleared.", value };
  } catch (error) {
    logged("save picture person failed", error);
    return { error: "That could not be saved. Try again.", value };
  }
}
