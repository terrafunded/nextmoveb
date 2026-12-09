/** What the Engine actions hand back to their forms. */

/** A plain sentence to show next to a control, or the reason it did not work. */
export type NoteState = {
  note?: string;
  error?: string;
  /** What was typed, sent back on an error so the field keeps it. */
  value?: string;
};

/** A fresh access link. It is returned once and never stored in the page. */
export type LinkState = {
  url?: string;
  who?: string;
  error?: string;
  /** What was typed, sent back on an error so the form keeps it. */
  values?: { name: string; email: string; role: "admin" | "member" };
};

/** What the browser may know about a member. */
export type MemberRow = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "member";
  receives_email: boolean;
};
