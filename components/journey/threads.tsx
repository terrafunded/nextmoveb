"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { IdeaState, Threads, ThreadIdea } from "@/lib/threads";

/**
 * The map of threads: every opportunity on the left, the reasons the member
 * tapped in the middle, what those reasons add up to on the right. Nothing is
 * drawn that a reaction does not back, so it changes only when they react.
 */

type Focus = { kind: "idea" | "reason" | "pattern"; key: string } | null;
type Point = { x: number; y: number };

const INK = "var(--color-tx)";
const BLUE = "var(--color-brand)";
const GREY = "#8A96A8";
const AMBER = "#E0A030";
const GROUND = "var(--color-s1)";
const HEAD: CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: 1, fill: "var(--color-tx3)" };
/** Text that stays readable over a thread or a dot that runs behind it. */
const HALO: CSSProperties = { paintOrder: "stroke", stroke: GROUND, strokeWidth: 4, strokeLinejoin: "round" };

const DOT: Record<IdeaState, { r: number; fill: string; stroke: string; ring: number }> = {
  wait: { r: 4.5, fill: GROUND, stroke: INK, ring: 0 },
  keep: { r: 5.5, fill: BLUE, stroke: BLUE, ring: 0 },
  fin: { r: 7, fill: BLUE, stroke: BLUE, ring: 12 },
  chosen: { r: 8, fill: BLUE, stroke: BLUE, ring: 14 },
  pass: { r: 3.5, fill: "var(--color-line3)", stroke: "var(--color-line3)", ring: 0 },
};

const STATE_WORD: Record<IdeaState, string> = {
  wait: "Waiting for your reaction",
  keep: "Kept",
  fin: "Finalist",
  chosen: "The one you picked",
  pass: "Passed on",
};

const EMPTY = "As you react, the reasons you tap and the notes you write can reveal patterns here.";
const WRITING = "Being written from your reactions. It shows up here in a moment.";

const linkKey = (idea: string, reason: string) => `${idea}>${reason}`;
const cut = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, Math.max(3, max - 1)).trimEnd()}…`);

function stateLabel(idea: ThreadIdea) {
  if (!idea.reaction) return STATE_WORD[idea.state];
  if (idea.state === "fin" || idea.state === "chosen") return `${STATE_WORD[idea.state]} · ${idea.reaction}`;
  return idea.reaction;
}

/** Everything a hover or a tap lights up, as sets of keys. */
function related(data: Threads, focus: Focus) {
  if (!focus) return null;
  const ideas = new Set<string>();
  const reasons = new Set<string>();
  const patterns = new Set<string>();
  if (focus.kind === "idea") {
    if (!data.ideas.some((i) => i.id === focus.key)) return null;
    ideas.add(focus.key);
    data.links.filter((l) => l.idea === focus.key).forEach((l) => reasons.add(l.reason));
    data.patterns.forEach((p) => {
      if (p.direct.includes(focus.key) || p.via.includes(focus.key)) patterns.add(p.text);
    });
  } else if (focus.kind === "reason") {
    if (!data.reasons.some((r) => r.key === focus.key)) return null;
    reasons.add(focus.key);
    data.patterns.forEach((p) => p.reasons.includes(focus.key) && patterns.add(p.text));
    data.links.filter((l) => l.reason === focus.key).forEach((l) => ideas.add(l.idea));
  } else {
    const pattern = data.patterns.find((p) => p.text === focus.key);
    if (!pattern) return null;
    patterns.add(focus.key);
    pattern.reasons.forEach((r) => reasons.add(r));
    pattern.direct.forEach((id) => ideas.add(id));
    pattern.via.forEach((id) => ideas.add(id));
  }
  return { ideas, reasons, patterns };
}

/** One line under the map: what is in focus, or how to read the marks. */
function Caption({ data, focus, narrow }: { data: Threads; focus: Focus; narrow: boolean }) {
  if (focus?.kind === "idea") {
    const idea = data.ideas.find((i) => i.id === focus.key);
    if (!idea) return null;
    const tapped = data.links.filter((l) => l.idea === idea.id);
    const pulls = tapped.filter((l) => l.tone === "pull").map((l) => l.reason);
    const concerns = tapped.filter((l) => l.tone === "concern").map((l) => l.reason);
    return (
      <>
        <b className="font-semibold text-tx">{idea.name}.</b> {stateLabel(idea)}.{" "}
        {pulls.length > 0 ? <span><b>What appealed to you</b> · {pulls.join(", ")}.{" "}</span> : null}
        {concerns.length > 0 ? <span><b>Concerns</b> · {concerns.join(", ")}.{" "}</span> : null}
        {narrow ? (
          <Link href={idea.href} className="font-semibold whitespace-nowrap">
            Open it
          </Link>
        ) : null}
      </>
    );
  }
  if (focus?.kind === "reason") {
    const reason = data.reasons.find((r) => r.key === focus.key);
    if (!reason) return null;
    return (
      <>
        <b className="font-semibold text-tx">{reason.key}.</b>{" "}
        You tapped it on {reason.count} {reason.count === 1 ? "opportunity" : "opportunities"}.
      </>
    );
  }
  if (focus?.kind === "pattern") {
    const pattern = data.patterns.find((p) => p.text === focus.key);
    if (!pattern) return null;
    return (
      <>
        <b className="font-semibold text-tx">{pattern.text}.</b>{" "}
        It comes from {pattern.weight} {pattern.weight === 1 ? "opportunity" : "opportunities"} you reacted to.
      </>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="inline-flex items-center gap-1.5">
        <i className="h-[9px] w-[9px] rounded-full bg-brand" aria-hidden /> Kept
      </span>
      <span className="inline-flex items-center gap-1.5">
        <i className="h-[9px] w-[9px] rounded-full border-[1.6px] border-tx" aria-hidden /> Waiting
      </span>
      <span className="inline-flex items-center gap-1.5">
        <i className="h-[7px] w-[7px] rounded-full bg-line3" aria-hidden /> Passed on
      </span>
      {data.links.some((l) => l.tone === "concern") ? (
        <span className="inline-flex items-center gap-1.5">
          <i className="w-4 border-t border-dashed border-tx3" aria-hidden /> Concern
        </span>
      ) : null}
      <span>{narrow ? "Tap a dot to follow its threads." : "Point at anything to follow its threads."}</span>
      {data.hidden > 0 ? (
        <span className="num">
          {data.hidden} earlier {data.hidden === 1 ? "pass is" : "passes are"} not drawn.
        </span>
      ) : null}
    </span>
  );
}

export function ThreadsMap({
  data,
  searching,
  writing,
}: {
  data: Threads;
  /** True while the engine is looking for more opportunities. */
  searching: boolean;
  /** True while the engine is writing what the reactions add up to. */
  writing: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [focus, setFocus] = useState<Focus>(null);
  /** Where each pattern ended up once the browser laid its text out. */
  const [placed, setPlaced] = useState<{ at: Record<string, number>; need: number }>({ at: {}, need: 0 });
  // What was on the map when the page opened. Those arrive in sequence; what the
  // member adds afterwards by reacting arrives at once.
  const [opening] = useState(
    () =>
      new Set([
        ...data.ideas.map((i) => i.id),
        ...data.links.map((l) => linkKey(l.idea, l.reason)),
        ...data.patterns.map((p) => p.text),
      ]),
  );

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const narrow = width > 0 && width < 700;
  const n = data.ideas.length;
  const W = width;
  const radius = (count: number) => 3.5 + Math.min(count, 6) * 0.85;
  const rows = data.reasons.map((reason) => 21 + 2 * radius(reason.count));
  const keepCount = data.reasons.filter((r) => r.tone === "pull").length;
  const SPLIT = keepCount > 0 && keepCount < data.reasons.length ? 14 : 0;
  const reasonsNeed = 30 + rows.reduce((sum, row) => sum + row, 0) + SPLIT + 10;
  // Wrap dense rows on a phone so neighboring touch targets do not overlap.
  const columns = Math.max(1, Math.floor(W / 28));
  const extraRows = (count: number) => Math.max(0, Math.ceil(count / columns) - 1);
  const wrap = (i: number, count: number, top: number) => {
    const row = Math.floor(i / columns);
    const across = Math.min(columns, count - row * columns);
    return {
      x: across === 1 ? W / 2 : 14 + ((W - 28) * (i % columns)) / (across - 1),
      y: top + row * 30,
    };
  };
  const compact = (data.reasons.length ? 208 : 60) + 30 * (extraRows(n) + extraRows(data.reasons.length));
  const base = narrow ? compact : Math.max(210, 64 + (n - 1) * 16, reasonsNeed);
  const H = Math.max(base, narrow ? 0 : placed.need);
  const xi = Math.min(250, Math.round(W * 0.26));
  const xr = Math.round(W * 0.52);
  const xp = Math.round(W * 0.705);
  const wp = W - xp;
  const patternKeys = data.patterns.map((p) => `${p.text}:${p.weight}`).join("|");

  useLayoutEffect(() => {
    const element = column.current;
    if (!element) return;
    const measure = () => {
      const at: Record<string, number> = {};
      element.querySelectorAll<HTMLElement>("[data-pattern]").forEach((node) => {
        at[node.dataset.pattern as string] = Math.round(node.offsetTop + node.offsetHeight / 2);
      });
      const inner = element.firstElementChild as HTMLElement | null;
      const need = inner ? inner.offsetHeight + 40 : 0;
      setPlaced((now) =>
        now.need === need && JSON.stringify(now.at) === JSON.stringify(at) ? now : { at, need },
      );
    };
    measure();
    // The display font can arrive after the first layout and move every line.
    document.fonts?.ready.then(measure).catch(() => undefined);
  }, [patternKeys, wp, H, narrow]);

  const lit = useMemo(() => related(data, focus), [data, focus]);
  const dim = (on: boolean): number => (lit && !on ? 0.1 : 1);
  const toggle = (next: NonNullable<Focus>) =>
    setFocus((now) => (now && now.kind === next.kind && now.key === next.key ? null : next));
  const hover = (next: NonNullable<Focus>) => ({
    onMouseEnter: () => setFocus(next),
    onMouseLeave: () => setFocus(null),
    onFocus: () => setFocus(next),
    onBlur: () => setFocus(null),
  });

  const tap = (next: NonNullable<Focus>) => ({
    tabIndex: 0,
    role: "button",
    "aria-pressed": focus?.kind === next.kind && focus.key === next.key,
    onClick: () => toggle(next),
    onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggle(next);
      }
    },
  });

  const foot = searching && !narrow ? 40 : 20;
  const ideaAt = new Map<string, Point>();
  data.ideas.forEach((idea, i) => {
    ideaAt.set(
      idea.id,
      narrow
        ? wrap(i, n, 32)
        : { x: xi, y: n === 1 ? H / 2 : 42 + ((H - 42 - foot) * i) / (n - 1) },
    );
  });
  const spare = Math.max(0, H - reasonsNeed) / Math.max(data.reasons.length, 1);
  const reasonAt = new Map<string, Point>();
  let cursor = 30;
  data.reasons.forEach((reason, i) => {
    if (i === keepCount) cursor += SPLIT;
    const r = radius(reason.count);
    reasonAt.set(
      reason.key,
      narrow
        ? wrap(i, data.reasons.length, 164 + 30 * extraRows(n))
        : { x: xr, y: cursor + spare / 2 + rows[i] - r - 4 },
    );
    cursor += rows[i] + spare;
  });

  const middle = 98 + 30 * extraRows(n);
  const curve = (a: Point, b: Point) =>
    narrow
      ? `M${a.x.toFixed(1)} ${a.y} C${a.x.toFixed(1)} ${middle} ${b.x.toFixed(1)} ${middle} ${b.x.toFixed(1)} ${b.y}`
      : `M${a.x} ${a.y.toFixed(1)} C${(a.x + (b.x - a.x) * 0.5).toFixed(1)} ${a.y.toFixed(1)} ${(b.x - (b.x - a.x) * 0.5).toFixed(1)} ${b.y.toFixed(1)} ${b.x} ${b.y.toFixed(1)}`;

  const reactedIdeas = data.ideas.filter((i) => data.links.some((l) => l.idea === i.id));
  const order = new Map(reactedIdeas.map((idea, j) => [idea.id, j]));
  const spread = 1.6 / Math.max(reactedIdeas.length, 1);
  const delayOf = (key: string, staged: number): CSSProperties => ({
    animationDelay: `${(opening.has(key) ? staged : 0.15).toFixed(2)}s`,
  });
  const pulses = data.links.filter((l) => l.tone === "pull").slice(0, 10);
  const labelSize = n > 22 ? 10 : n > 12 ? 10.5 : 12;
  const labelRoom = Math.max(8, Math.floor((xi - 22) / (labelSize * 0.56)));

  const ideaMark = (idea: ThreadIdea, i: number) => {
    const at = ideaAt.get(idea.id) as Point;
    const mark = DOT[idea.state];
    const on = !lit || lit.ideas.has(idea.id);
    const stagger = Math.min(0.6, i * 0.03);
    const inner = (
      <g className="th-fade" style={{ ...delayOf(idea.id, stagger), opacity: dim(on) }}>
        {idea.fresh ? (
          <circle className="th-ping" cx={at.x} cy={at.y} r={4} fill="none" stroke={BLUE} strokeWidth={1.2} />
        ) : null}
        {mark.ring ? (
          <circle
            cx={at.x}
            cy={at.y}
            r={mark.ring}
            fill="none"
            stroke={BLUE}
            strokeWidth={idea.state === "chosen" ? 2.4 : 1.4}
          />
        ) : null}
        <circle
          className="th-dot th-pop"
          style={delayOf(idea.id, stagger)}
          cx={at.x}
          cy={at.y}
          r={mark.r}
          fill={mark.fill}
          stroke={mark.stroke}
          strokeWidth={1.6}
        />
        {narrow ? null : (
          <text
            x={at.x - (mark.ring ? mark.ring + 6 : 12)}
            y={at.y + 4}
            textAnchor="end"
            style={{
              ...HALO,
              fontSize: labelSize,
              fontWeight: idea.state === "fin" || idea.state === "chosen" ? 700 : 400,
              fill: idea.state === "pass" ? GREY : INK,
            }}
          >
            {cut(idea.name, labelRoom)}
          </text>
        )}
        {/* A larger target than the dot itself. */}
        <circle cx={at.x} cy={at.y} r={13} fill="transparent" />
      </g>
    );
    return narrow ? (
      <g
        key={idea.id}
        aria-label={`${idea.name}. ${stateLabel(idea)}`}
        style={{ cursor: "pointer" }}
        {...tap({ kind: "idea", key: idea.id })}
      >
        {inner}
      </g>
    ) : (
      <Link
        key={idea.id}
        href={idea.href}
        aria-label={`${idea.name}. ${stateLabel(idea)}`}
        className="th-link"
        {...hover({ kind: "idea", key: idea.id })}
      >
        {inner}
      </Link>
    );
  };

  const patternStyle = (i: number, weight: number, key: string): CSSProperties => {
    const size = narrow ? 17 : Math.min(wp < 250 ? 20 : 26, (wp < 250 ? 14 : 15) + Math.min(weight, 5) * 2.2);
    return {
      fontSize: size,
      lineHeight: 1.15,
      color: i === 0 ? BLUE : i < 3 ? INK : "var(--color-tx2)",
      opacity: dim(!lit || lit.patterns.has(key)),
    };
  };

  return (
    <div className="threads flex flex-col gap-3">
      <div ref={box} className="relative w-full" style={{ height: width ? H : base }}>
        {width > 0 ? (
          <>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="absolute inset-0 block h-full w-full overflow-visible"
              role="group"
              aria-label="Each idea connected to the reasons you gave, and what those reasons add up to"
            >
              {narrow ? (
                <>
                  <text x={0} y={10} style={HEAD}>
                    IDEAS
                  </text>
                  {data.reasons.length > 0 ? (
                    <text x={0} y={H - 12} style={HEAD}>
                      YOUR REASONS
                    </text>
                  ) : null}
                </>
              ) : (
                <>
                  <text x={xi} y={14} textAnchor="end" style={HEAD}>
                    IDEAS
                  </text>
                  {data.reasons.length > 0 ? (
                    <text x={xr} y={14} textAnchor="middle" style={HEAD}>
                      YOUR REASONS
                    </text>
                  ) : null}
                  <text x={xp} y={14} style={HEAD}>
                    WHAT YOU WANT
                  </text>
                </>
              )}

              {/* From a reason to what it adds up to. */}
              {narrow
                ? null
                : data.patterns.flatMap((pattern) => {
                    const y = placed.at[pattern.text];
                    if (y == null) return [];
                    const on = !lit || lit.patterns.has(pattern.text);
                    return [
                      ...pattern.reasons.map((reason) => {
                        const b = reasonAt.get(reason) as Point;
                        const mid = (b.x + (xp - b.x) * 0.55).toFixed(1);
                        const live = Boolean(lit) && on && Boolean(lit?.reasons.has(reason));
                        return (
                          <path
                            key={`${reason}>${pattern.text}`}
                            className="th-fade"
                            style={{
                              ...delayOf(pattern.text, 2),
                              opacity: dim(on && (!lit || lit.reasons.has(reason))),
                            }}
                            d={`M${b.x} ${b.y.toFixed(1)} C${mid} ${b.y.toFixed(1)} ${mid} ${y} ${xp - 10} ${y}`}
                            fill="none"
                            stroke={live ? BLUE : "var(--color-line3)"}
                            strokeWidth={live ? 1.6 : 1.2}
                          />
                        );
                      }),
                      // From an opportunity straight to a pattern: it came from the member's own words.
                      ...pattern.direct.map((id) => {
                        const a = ideaAt.get(id) as Point;
                        return (
                          <path
                            key={`${id}>>${pattern.text}`}
                            className="th-fade"
                            style={{
                              ...delayOf(pattern.text, 2),
                              opacity: dim(on && (!lit || lit.ideas.has(id))) * (lit ? 0.7 : 0.3),
                            }}
                            d={`M${a.x} ${a.y.toFixed(1)} C${(a.x + (xp - a.x) * 0.45).toFixed(1)} ${a.y.toFixed(1)} ${(xp - (xp - a.x) * 0.4).toFixed(1)} ${y} ${xp - 10} ${y}`}
                            pathLength={1}
                            fill="none"
                            stroke={BLUE}
                            strokeWidth={1.2}
                            strokeDasharray="0.005 0.011"
                          />
                        );
                      }),
                    ];
                  })}

              {/* From an opportunity to each reason tapped on it. */}
              {data.links.map((link) => {
                const key = linkKey(link.idea, link.reason);
                const concern = link.tone === "concern";
                const on = !lit || (lit.ideas.has(link.idea) && lit.reasons.has(link.reason));
                return (
                  <path
                    key={key}
                    className={concern ? "th-fade" : "th-draw"}
                    style={{ ...delayOf(key, 0.4 + (order.get(link.idea) ?? 0) * spread), opacity: dim(on) }}
                    d={curve(ideaAt.get(link.idea) as Point, reasonAt.get(link.reason) as Point)}
                    pathLength={1}
                    fill="none"
                    stroke={concern ? GREY : BLUE}
                    strokeOpacity={concern ? 0.8 : link.strong ? 0.85 : 0.5}
                    strokeWidth={concern ? 1.2 : link.strong ? 2.4 : 1.5}
                    strokeDasharray={concern ? "0.012 0.012" : undefined}
                  />
                );
              })}

              {/* A spark running along what was kept, so the map is never still. */}
              {lit
                ? null
                : pulses.map((link, i) => (
                    <path
                      key={`p${linkKey(link.idea, link.reason)}`}
                      className="th-pulse"
                      style={{ animationDelay: `-${((i * 1.3) % 3.2).toFixed(1)}s` }}
                      d={curve(ideaAt.get(link.idea) as Point, reasonAt.get(link.reason) as Point)}
                      pathLength={1}
                      fill="none"
                      stroke={BLUE}
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                  ))}

              {/* The engine at work: the place where the next one will land. */}
              {searching && !narrow ? (
                <g>
                  <path
                    className="th-pulse"
                    d={`M0 ${H - 12} L${xi} ${H - 12}`}
                    pathLength={1}
                    fill="none"
                    stroke={AMBER}
                    strokeWidth={3}
                    strokeLinecap="round"
                  />
                  <circle className="th-ping" cx={xi} cy={H - 12} r={4} fill="none" stroke={AMBER} strokeWidth={1.2} />
                  <circle cx={xi} cy={H - 12} r={3.5} fill={GROUND} stroke={AMBER} strokeWidth={1.6} strokeDasharray="2 2" />
                  <text x={xi - 12} y={H - 8} textAnchor="end" style={{ ...HALO, fontSize: 11, fill: "var(--color-tx3)" }}>
                    Looking for more
                  </text>
                </g>
              ) : null}

              {data.reasons.map((reason) => {
                const at = reasonAt.get(reason.key) as Point;
                const on = !lit || lit.reasons.has(reason.key);
                const r = radius(reason.count);
                return (
                  <g
                    key={reason.key}
                    tabIndex={0}
                    aria-label={`${reason.key}. Tapped on ${reason.count}.`}
                    className={narrow ? undefined : "th-link"}
                    style={{ opacity: dim(on), cursor: narrow ? "pointer" : "default" }}
                    {...(narrow ? tap({ kind: "reason", key: reason.key }) : hover({ kind: "reason", key: reason.key }))}
                  >
                    <circle className="th-dot" cx={at.x} cy={at.y} r={r} fill={reason.tone === "pull" ? BLUE : GREY} />
                    {narrow ? null : (
                      <text
                        x={at.x}
                        y={at.y - r - 4}
                        textAnchor="middle"
                        style={{ ...HALO, fontSize: 11, fill: "var(--color-tx2)" }}
                      >
                        {reason.label}
                      </text>
                    )}
                    <rect
                      x={narrow ? at.x - 13 : at.x - 70}
                      y={narrow ? at.y - 14 : at.y - r - 16}
                      width={narrow ? 26 : 140}
                      height={narrow ? 28 : r * 2 + 18}
                      fill="transparent"
                    />
                  </g>
                );
              })}

              {data.ideas.map(ideaMark)}
            </svg>

            {narrow ? null : (
              <div ref={column} className="absolute top-0 flex flex-col justify-center" style={{ left: xp, width: wp, height: H }}>
                <div className="flex flex-col gap-3.5 pt-5">
                  {data.patterns.map((pattern, i) => (
                    <button
                      key={pattern.text}
                      type="button"
                      data-pattern={pattern.text}
                      className="display th-fade th-link block border-0 bg-transparent p-0 text-left text-balance"
                      style={{ ...delayOf(pattern.text, 2.1), ...patternStyle(i, pattern.weight, pattern.text) }}
                      {...hover({ kind: "pattern", key: pattern.text })}
                    >
                      {pattern.text}
                    </button>
                  ))}
                  {data.patterns.length === 0 ? (
                    <p className="m-0 max-w-[300px] text-[14px] leading-5 text-tx3">{writing ? WRITING : EMPTY}</p>
                  ) : null}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>

      {narrow ? (
        <div className="flex flex-col gap-2.5">
          <p className="cap m-0">What you want</p>
          {data.patterns.map((pattern, i) => (
            <button
              key={pattern.text}
              type="button"
              className="display th-fade block border-0 bg-transparent p-0 text-left"
              style={patternStyle(i, pattern.weight, pattern.text)}
              onClick={() => toggle({ kind: "pattern", key: pattern.text })}
            >
              {pattern.text}
            </button>
          ))}
          {data.patterns.length === 0 ? <p className="sm">{writing ? WRITING : EMPTY}</p> : null}
        </div>
      ) : null}

      <p className="m-0 min-h-[20px] text-[13px] leading-5 text-tx3" aria-live="polite">
        {width > 0 ? <Caption data={data} focus={lit ? focus : null} narrow={narrow} /> : null}
      </p>
    </div>
  );
}
