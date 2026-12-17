"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Plus, X } from "lucide-react";
import { LocalTime } from "@/components/local-time";
import { PageHeader, Pill } from "@/components/ui";
import { BUSINESS_PLANS, GOAL_BASES, type Profile } from "@/lib/types";
import { BUSINESS_PLAN_LABEL, GOAL_BASIS_LABEL, SIX_QUESTIONS } from "@/lib/vocab";
import { saveProfileAction } from "./actions";
import type { SaveState, Suggestion } from "./state";
import { Suggestions } from "./suggestions";
import { Switch } from "./switch";

type Contact = Profile["contacts"][number];
export type Version = { id: string; n: number; summary: string; created_at: string };

const INITIAL: SaveState = {};

/** The server keeps at most this many entries per list, of this many characters. */
const MAX_LIST = 20;
const MAX_ENTRY = 120;

const FIELD_LABEL = "flex flex-col gap-2 text-[13px] leading-[18px] font-medium text-tx2";
const FIELD_GRID = { gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))" };

const withCommas = (n: number | null) => (n == null ? "" : n.toLocaleString("en-US"));

function Box({ children, tight }: { children: ReactNode; tight?: boolean }) {
  return (
    <section className={`card flex flex-col p-5 md:p-6 ${tight ? "gap-2" : "gap-4"}`}>
      {children}
    </section>
  );
}

function BoxTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h2 className="h3">{title}</h2>
      {sub ? <p className="sm mt-0.5">{sub}</p> : null}
    </div>
  );
}

/** A number typed as text, so "$25,000" and "25000" both work. Empty means not set. */
function NumberField({
  label,
  name,
  value,
  prefix,
  suffix,
  hint,
}: {
  label: string;
  name: string;
  value: number | null;
  prefix?: string;
  suffix?: string;
  hint?: string;
}) {
  return (
    <label className={FIELD_LABEL}>
      {label}
      <span className="relative block">
        {prefix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[15px] font-semibold text-tx3"
          >
            {prefix}
          </span>
        ) : null}
        <input
          className="field num font-semibold"
          style={{ paddingLeft: prefix ? 26 : 12, paddingRight: suffix ? 76 : 12 }}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          name={name}
          defaultValue={withCommas(value)}
          placeholder="Not set"
        />
        {suffix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px] text-tx3"
          >
            {suffix}
          </span>
        ) : null}
      </span>
      {hint ? <span className="font-normal text-tx3">{hint}</span> : null}
    </label>
  );
}

/** One choice out of a short fixed list. */
function SelectField<T extends string>({
  label,
  name,
  value,
  options,
  labels,
  hint,
}: {
  label: string;
  name: string;
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  hint?: string;
}) {
  return (
    <label className={FIELD_LABEL}>
      {label}
      <select className="field font-semibold" name={name} defaultValue={value}>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option]}
          </option>
        ))}
      </select>
      {hint ? <span className="font-normal text-tx3">{hint}</span> : null}
    </label>
  );
}

function SwitchRow({
  id,
  name,
  title,
  sub,
  defaultChecked,
}: {
  id: string;
  name: string;
  title: string;
  sub?: string;
  defaultChecked: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <span id={id} className="text-[14px] leading-5 font-semibold">
          {title}
        </span>
        {sub ? <p className="sm">{sub}</p> : null}
      </div>
      <Switch name={name} labelledBy={id} defaultChecked={defaultChecked} />
    </div>
  );
}

const Divider = () => <div className="h-px bg-line" />;

/** Enter inside an "add" field adds the item instead of saving the whole profile. */
function onEnter(run: () => void) {
  return (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      run();
    }
  };
}

function Contacts({ value, onChange }: { value: Contact[]; onChange: (next: Contact[]) => void }) {
  const [who, setWho] = useState("");
  const [relation, setRelation] = useState("");
  const [editing, setEditing] = useState<number | null>(null);

  const patch = (index: number, change: Partial<Contact>) =>
    onChange(value.map((c, i) => (i === index ? { ...c, ...change } : c)));

  const add = () => {
    const name = who.trim();
    if (!name) return;
    if (value.some((c) => c.who.trim().toLowerCase() === name.toLowerCase())) {
      setWho("");
      setRelation("");
      return;
    }
    onChange([...value, { who: name, relation: relation.trim(), confirmed: true }]);
    setWho("");
    setRelation("");
  };

  return (
    <div className="flex flex-col gap-3">
      {value.length === 0 ? (
        <p className="sm">Nobody listed yet. Add the kinds of people who would take your call.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {value.map((contact, index) => (
            <li
              key={index}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line py-2 last:border-b-0"
            >
              {editing === index ? (
                <div className="flex min-w-0 flex-1 basis-[260px] flex-wrap gap-2">
                  <input
                    className="field min-w-0 flex-1 basis-[160px]"
                    aria-label="Who"
                    value={contact.who}
                    onChange={(e) => patch(index, { who: e.target.value })}
                    onKeyDown={onEnter(() => setEditing(null))}
                  />
                  <input
                    className="field min-w-0 flex-1 basis-[160px]"
                    aria-label="How you know them"
                    placeholder="Current clients"
                    value={contact.relation}
                    onChange={(e) => patch(index, { relation: e.target.value })}
                    onKeyDown={onEnter(() => setEditing(null))}
                  />
                </div>
              ) : (
                <div className="min-w-0 flex-1 basis-[200px]">
                  <div className="text-[14px] leading-5 font-semibold break-words">
                    {contact.who}
                  </div>
                  {contact.relation ? <p className="sm break-words">{contact.relation}</p> : null}
                </div>
              )}
              <span className="flex flex-wrap items-center gap-2">
                {contact.confirmed ? (
                  <Pill tone="green">Confirmed</Pill>
                ) : (
                  <Pill tone="amber">To confirm</Pill>
                )}
                <button
                  type="button"
                  className="btn bg sm-btn"
                  style={{ minHeight: 44 }}
                  onClick={() => setEditing(editing === index ? null : index)}
                >
                  {editing === index ? "Done" : "Fix"}
                </button>
                <button
                  type="button"
                  className="btn bs sm-btn"
                  style={{ minHeight: 44 }}
                  onClick={() => patch(index, { confirmed: !contact.confirmed })}
                >
                  {contact.confirmed ? "Undo" : "Confirm"}
                </button>
                <button
                  type="button"
                  className="btn bg"
                  style={{ padding: 0, width: 44 }}
                  aria-label={`Remove ${contact.who}`}
                  onClick={() => {
                    setEditing(null);
                    onChange(value.filter((_, i) => i !== index));
                  }}
                >
                  <X size={16} strokeWidth={1.75} aria-hidden />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          className="field min-w-0 flex-1 basis-[180px]"
          aria-label="Who you can reach"
          placeholder="Plant managers, contractors, a former boss"
          value={who}
          onChange={(e) => setWho(e.target.value)}
          onKeyDown={onEnter(add)}
        />
        <input
          className="field min-w-0 flex-1 basis-[160px]"
          aria-label="How you know them"
          placeholder="Current clients"
          value={relation}
          onChange={(e) => setRelation(e.target.value)}
          onKeyDown={onEnter(add)}
        />
        <button type="button" className="btn bs" onClick={add}>
          <Plus size={16} strokeWidth={1.75} aria-hidden />
          Add
        </button>
      </div>
      <p className="sm">
        Until you confirm them, every opportunity that leans on them shows To confirm.
      </p>
    </div>
  );
}

/**
 * A short list the member adds to and removes from. It travels with the form as
 * JSON. Text typed but not added yet is saved too, so nothing is lost on "Save".
 */
function Chips({
  name,
  label,
  placeholder,
  emptyHint,
  value,
  onChange,
}: {
  name: string;
  /** What the "add" field is for, read by screen readers. */
  label: string;
  placeholder: string;
  emptyHint?: string;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const full = value.length >= MAX_LIST;
  const has = (item: string) => value.some((v) => v.toLowerCase() === item.toLowerCase());

  const add = () => {
    const item = draft.trim();
    if (item && !has(item) && !full) onChange([...value, item]);
    setDraft("");
  };

  const typed = draft.trim();
  const sent = typed && !has(typed) && !full ? [...value, typed] : value;

  return (
    <div className="flex flex-col gap-3">
      {value.length > 0 ? (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {value.map((item) => (
            <li key={item} className="max-w-full">
              <button
                type="button"
                className="chip max-w-full"
                style={{
                  background: "var(--color-s2)",
                  color: "var(--color-tx)",
                  minHeight: 44,
                  height: "auto",
                  padding: "8px 12px",
                  borderRadius: 12,
                  whiteSpace: "normal",
                  textAlign: "left",
                }}
                aria-label={`Remove ${item}`}
                onClick={() => onChange(value.filter((v) => v !== item))}
              >
                <span className="min-w-0 break-words">{item}</span>
                <X size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      ) : emptyHint ? (
        <p className="sm">{emptyHint}</p>
      ) : null}
      {full ? (
        <p className="sm">That is the most this list holds. Remove one to add another.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <input
            className="field min-w-0 flex-1 basis-[220px]"
            aria-label={label}
            placeholder={placeholder}
            maxLength={MAX_ENTRY}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onEnter(add)}
          />
          <button type="button" className="btn bs" onClick={add}>
            <Plus size={16} strokeWidth={1.75} aria-hidden />
            Add
          </button>
        </div>
      )}
      <input type="hidden" name={name} value={JSON.stringify(sent)} />
    </div>
  );
}

function SubTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h3 className="m-0 text-[15px] leading-[22px] font-semibold">{title}</h3>
      {sub ? <p className="sm mt-0.5">{sub}</p> : null}
    </div>
  );
}

export function ProfileForm({
  profile,
  completed,
  hasValues,
  saved,
  emailOn,
  versions,
  suggestions,
}: {
  profile: Profile;
  /** False until the first save, which is what starts the research. */
  completed: boolean;
  hasValues: boolean;
  /** True right after a save. */
  saved: boolean;
  emailOn: boolean;
  versions: Version[];
  /** Rules the member's own answers point to. Shown once the profile is saved. */
  suggestions: Suggestion[];
}) {
  const [state, formAction, pending] = useActionState(saveProfileAction, INITIAL);
  const [contacts, setContacts] = useState<Contact[]>(profile.contacts);
  const [dealBreakers, setDealBreakers] = useState<string[]>(profile.deal_breakers);
  const [preferences, setPreferences] = useState<string[]>(profile.preferences);
  const [keep, setKeep] = useState<string[]>(profile.keep);
  const [strengths, setStrengths] = useState<string[]>(profile.strengths);
  const [enjoys, setEnjoys] = useState<string[]>(profile.enjoys);
  const [businessConfirmed, setBusinessConfirmed] = useState(profile.business_confirmed);

  const saveLabel = pending ? "Saving" : "Save profile";

  // Sent by hand instead of through the form's action: React clears a form after
  // its action runs, and a save that fails must leave every field as it was typed.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <PageHeader
        title="My profile"
        sub="What you are aiming for and how you are willing to get there. The engine reads this before every search."
      >
        <button type="submit" className="btn bp hidden md:inline-flex" disabled={pending}>
          {saveLabel}
        </button>
      </PageHeader>

      {!completed ? (
        <p
          className="m-0 rounded-lg border border-brand bg-brandsoft px-4 py-3 text-[15px] leading-[22px]"
          role="status"
        >
          {hasValues
            ? "These are starting values. Review them and save: research starts when you do."
            : "Fill this in and save. Research starts when you do."}
        </p>
      ) : null}

      {saved && !state.error ? (
        <p
          className="m-0 rounded-lg border border-ok/40 bg-ok/10 px-4 py-3 text-[15px] leading-[22px] text-ok"
          role="status"
        >
          Saved. The engine uses it from the next search.
        </p>
      ) : null}

      {state.error ? (
        <p
          className="m-0 rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-[15px] leading-[22px] text-bad"
          role="alert"
        >
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[3_1_480px] flex-col gap-6">
          <Box>
            <BoxTitle
              title="What you are aiming for"
              sub="The engine looks for a believable path to this figure. The size of one deal does not matter by itself."
            />
            <div className="grid items-start gap-4" style={FIELD_GRID}>
              <NumberField
                label="What you want to clear in a year"
                name="annual_income_goal"
                value={profile.annual_income_goal}
                prefix="$"
              />
              <NumberField
                label="Enough for the life you want"
                name="enough_income"
                value={profile.enough_income}
                prefix="$"
                hint="What covers your needs each year. Your growth goal can be higher."
              />
              <SelectField
                label="That figure is"
                name="goal_basis"
                value={profile.goal_basis}
                options={GOAL_BASES}
                labels={GOAL_BASIS_LABEL}
              />
              <label className={FIELD_LABEL}>
                Where you live
                <input
                  className="field"
                  type="text"
                  name="location"
                  autoComplete="address-level2"
                  defaultValue={profile.location}
                  placeholder="City, State"
                />
                <span className="font-normal text-tx3">Needed for any rule about your state.</span>
              </label>
            </div>
          </Box>

          <Box>
            <BoxTitle
              title="Your limits"
              sub="Leave any of these empty if you have not decided. The engine asks instead of assuming."
            />
            <div className="grid items-start gap-4" style={FIELD_GRID}>
              <NumberField
                label="Capital you can put in"
                name="capital"
                value={profile.capital}
                prefix="$"
              />
              <NumberField
                label="Most debt you would take on"
                name="max_debt"
                value={profile.max_debt}
                prefix="$"
              />
              <NumberField
                label="How long you can go without getting paid"
                name="months_without_pay"
                value={profile.months_without_pay}
                suffix="months"
              />
              <NumberField
                label="Hours per week while you make the change"
                name="hours_per_week"
                value={profile.hours_per_week}
                suffix="hours"
              />
              <NumberField
                label="Budget to research and test"
                name="research_budget"
                value={profile.research_budget}
                prefix="$"
              />
            </div>
          </Box>

          <Box>
            <BoxTitle
              title="Deal-breakers"
              sub="The engine drops anything that breaks one of these, and shows you which in the Engine page."
            />
            <Chips
              name="deal_breakers"
              label="A deal-breaker"
              placeholder="Something you will not do, whatever it pays"
              emptyHint="None yet. Without any, nothing is dropped for you."
              value={dealBreakers}
              onChange={setDealBreakers}
            />
          </Box>

          <Box>
            <BoxTitle
              title="Preferences"
              sub="The engine favors these and tells you when an opportunity bends one."
            />
            <Chips
              name="preferences"
              label="A preference"
              placeholder="Something you would rather have"
              emptyHint="None yet."
              value={preferences}
              onChange={setPreferences}
            />
          </Box>

          <Box>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <BoxTitle
                title="Your current business"
                sub="What you have today, and what any next move is measured against."
              />
              {businessConfirmed ? (
                <Pill tone="green">Confirmed</Pill>
              ) : (
                <Pill tone="amber">To confirm</Pill>
              )}
            </div>
            <label className={FIELD_LABEL}>
              Name
              <input
                className="field font-semibold"
                type="text"
                name="business_name"
                autoComplete="organization"
                defaultValue={profile.business_name}
                placeholder="The business you run or work in"
              />
            </label>
            <label className={FIELD_LABEL}>
              What it does and who it serves
              <textarea
                className="field"
                name="business_description"
                rows={2}
                defaultValue={profile.business_description}
                placeholder="What you sell, and the kinds of clients you serve"
              />
            </label>
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <span id="business-right" className="text-[14px] leading-5 font-semibold">
                  This is right
                </span>
                <p className="sm">Until you say so, it counts as To confirm.</p>
              </div>
              <Switch
                name="business_confirmed"
                labelledBy="business-right"
                checked={businessConfirmed}
                onChange={setBusinessConfirmed}
              />
            </div>

            <Divider />

            <div className="grid items-start gap-4" style={FIELD_GRID}>
              <NumberField
                label="What it leaves you in a year today"
                name="business_income"
                value={profile.business_income}
                prefix="$"
                hint="The baseline every opportunity is compared with."
              />
              <SelectField
                label="What you plan to do with it"
                name="business_plan"
                value={profile.business_plan}
                options={BUSINESS_PLANS}
                labels={BUSINESS_PLAN_LABEL}
              />
            </div>

            <Divider />

            <SubTitle
              title="What you want to keep from it"
              sub="For example: it keeps earning when I step away."
            />
            <Chips
              name="keep"
              label="Something to keep from your current business"
              placeholder="What already works for you"
              value={keep}
              onChange={setKeep}
            />
          </Box>

          <Box>
            <BoxTitle title="What you are good at" />
            <Chips
              name="strengths"
              label="Something you are good at"
              placeholder="Solving problems, selling, building systems"
              value={strengths}
              onChange={setStrengths}
            />

            <Divider />

            <SubTitle title="What you would gladly do every week" />
            <Chips
              name="enjoys"
              label="Something you would gladly do every week"
              placeholder="Work you would not mind repeating"
              emptyHint="Not sure yet is fine. Your reactions to real opportunities will show it."
              value={enjoys}
              onChange={setEnjoys}
            />
          </Box>

          <Box>
            <BoxTitle
              title="Who you can really reach"
              sub="They decide which opportunities you can actually enter."
            />
            <Contacts value={contacts} onChange={setContacts} />
            <input type="hidden" name="contacts" value={JSON.stringify(contacts)} />
          </Box>

          <Box tight>
            <h2 className="h3 mb-1">How you are willing to get in</h2>
            <SwitchRow
              id="way-learn"
              name="learn_specialty"
              title="Learn a specialty"
              sub="You would spend time learning a niche before the first sale."
              defaultChecked={profile.learn_specialty}
            />
            <Divider />
            <SwitchRow
              id="way-partner"
              name="partner_up"
              title="Work with a partner"
              sub="A partner could find customers, close sales or help deliver the work."
              defaultChecked={profile.partner_up}
            />
          </Box>

          <Box>
            <BoxTitle
              title="Anything else the engine should know"
              sub="Industries you know, things you would never do, people who owe you a favor."
            />
            <textarea
              className="field"
              name="more"
              rows={4}
              aria-label="Anything else the engine should know"
              defaultValue={profile.more}
            />
          </Box>
        </div>

        <div className="flex min-w-0 flex-[2_1_340px] flex-col gap-6">
          {completed ? <Suggestions suggestions={suggestions} /> : null}

          <Box>
            <BoxTitle
              title="What every opportunity must answer"
              sub="The same six questions for every dossier."
            />
            <ol className="m-0 flex list-none flex-col gap-3.5 p-0 text-[14px] leading-5 font-semibold">
              {SIX_QUESTIONS.map((question, index) => (
                <li key={question} className="flex items-start gap-3">
                  <span className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brandsoft text-[12px] font-bold text-brandtx">
                    {index + 1}
                  </span>
                  <span className="pt-0.5">{question}</span>
                </li>
              ))}
            </ol>
          </Box>

          <Box tight>
            <div className="mb-1">
              <h2 className="h3">Email</h2>
              <p className="sm mt-0.5">One email a day at most, with one thing in it.</p>
            </div>
            <SwitchRow
              id="email-opportunity"
              name="email_opportunity"
              title="The daily email: one opportunity to react to, or the one thing to do today"
              defaultChecked={profile.email_opportunity}
            />
            <Divider />
            <SwitchRow
              id="email-sunday"
              name="email_sunday"
              title="Sunday summary, with what to tell your group"
              defaultChecked={profile.email_sunday}
            />
            {/* Kept as it is stored: the daily email carries what this one used to. */}
            {profile.email_contact ? <input type="hidden" name="email_contact" value="on" /> : null}
            {!emailOn ? (
              <p className="sm mt-1 border-t border-line pt-3">
                Email is not connected yet. These apply once it is.
              </p>
            ) : null}
          </Box>

          <Box>
            <h2 className="h3">Versions</h2>
            {versions.length === 0 ? (
              <p className="sm">No versions yet. The first save is version 1.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-[13px] leading-[18px] text-tx2">
                {versions.map((version) => (
                  <li key={version.id} className="break-words">
                    <b className="num font-semibold text-tx">
                      {version.n} · <LocalTime iso={version.created_at} mode="date" />
                    </b>{" "}
                    {version.summary}
                  </li>
                ))}
              </ul>
            )}
          </Box>
        </div>
      </div>

      {/* Room for the save bar on phones, which sits above the tab bar. */}
      <div className="h-14 md:hidden" aria-hidden="true" />
      <div
        className="fixed inset-x-0 z-10 border-t border-line bg-bg/95 px-4 py-2 backdrop-blur md:hidden"
        style={{ bottom: "calc(56px + env(safe-area-inset-bottom))" }}
      >
        <button type="submit" className="btn bp w-full" disabled={pending}>
          {saveLabel}
        </button>
      </div>
    </form>
  );
}
