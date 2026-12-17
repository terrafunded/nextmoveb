"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { saveExperiment } from "@/lib/db";
import { ExperimentUpdateSchema, type ExperimentResult } from "@/lib/experiments";

export async function saveExperimentAction(formData: FormData): Promise<ExperimentResult> {
  await requireMember();
  const parsed = ExperimentUpdateSchema.safeParse({
    spoke: formData.get("spoke"),
    response: formData.get("response"),
    learned: formData.get("learned"),
    updated_at: formData.get("updated_at"),
  });
  if (!parsed.success) return "invalid";

  const { updated_at, ...draft } = parsed.data;
  let saved: boolean;
  try {
    saved = await saveExperiment(draft, updated_at);
  } catch {
    return "failed";
  }
  revalidatePath("/opportunities");
  return saved ? "saved" : "stale";
}
