"use client";

import { useSyncExternalStore } from "react";

type Mode = "date" | "time" | "datetime" | "relative";

function format(iso: string, mode: Mode): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = d
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .toLowerCase();
  if (mode === "date") return date;
  if (mode === "time") return time;
  if (mode === "datetime") return `${date}, ${time}`;
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const yesterday = new Date(today.getTime() - 86_400_000).toDateString() === d.toDateString();
  if (sameDay) return `Today, ${time}`;
  if (yesterday) return `Yesterday, ${time}`;
  return `${date}, ${time}`;
}

const subscribe = () => () => {};

/** A date in the viewer's own time zone. Rendered after hydration to avoid a mismatch. */
export function LocalTime({ iso, mode = "date" }: { iso: string | null; mode?: Mode }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!iso) return null;
  const text = hydrated ? format(iso, mode) : "";
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
