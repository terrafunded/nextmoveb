import { z } from "zod";

export const NOTE_LIMIT = 1500;
const note = z.string().trim().max(NOTE_LIMIT);
const version = z.iso.datetime({ offset: true });

/** The offer lives in the private workspace. Members only edit the observations. */
export const ExperimentSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  next_step: z.string().trim().min(1),
  spoke: z.boolean(),
  response: note,
  learned: note,
  updated_at: version.nullable(),
});
export type Experiment = z.infer<typeof ExperimentSchema>;

export const ExperimentUpdateSchema = ExperimentSchema.pick({ response: true, learned: true }).extend({
  spoke: z.enum(["yes", "no"]).transform((value) => value === "yes"),
  updated_at: z.union([version, z.literal("").transform(() => null)]),
}).refine((data) => data.spoke || !data.response);

export type ExperimentResult = "idle" | "saved" | "invalid" | "stale" | "failed";

export const EXPERIMENT = {
  heading: "Experiments",
  intro: "Try this alongside your daily ideas. Your 90-day plan stays the same.",
  waiting: "Ready to ask",
  spoken: "Conversation logged",
  next: "What to ask",
  add: "Log progress",
  edit: "Edit progress",
  spoke: "Have you discussed this offer with your accountant?",
  yes: "Yes",
  no: "Not yet",
  response: "What did they say?",
  learned: "What did you learn?",
  privacy: "Leave out client names, tax details and other sensitive information.",
  mismatch: "Choose Yes or clear the reply before saving.",
  save: "Save progress",
  pending: "Saving",
  cancel: "Cancel",
  close: "Close",
  saved: "Progress saved",
  invalid: "Check your answers and try again.",
  stale: "Someone updated this experiment. Copy any edits you want to keep, then close to see the latest notes.",
  failed: "Couldn’t save your progress. Your edits are still here. Please try again.",
} as const;
