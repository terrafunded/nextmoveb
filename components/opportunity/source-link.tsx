import type { Source } from "@/lib/types";
import { isSourceUrl } from "@/lib/source-url";

/** Only real web addresses become links. Anything else is left out. */
export function isLink(source: Source | null | undefined): source is Source {
  return !!source && isSourceUrl(source.url);
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function SourceLink({
  source,
  label = "Source",
}: {
  source: Source | null | undefined;
  label?: string;
}) {
  if (!isLink(source)) return null;
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={source.title || hostOf(source.url)}
      className="text-[13px] leading-[18px] font-semibold whitespace-nowrap"
    >
      {label}
    </a>
  );
}

/** One link reads "Source"; several read "Source 1", "Source 2". */
export function SourceLinks({ sources }: { sources: Source[] | null | undefined }) {
  const valid = (sources ?? []).filter(isLink);
  if (valid.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      {valid.map((source, i) => (
        <SourceLink
          key={`${source.url}-${i}`}
          source={source}
          label={valid.length === 1 ? "Source" : `Source ${i + 1}`}
        />
      ))}
    </span>
  );
}
