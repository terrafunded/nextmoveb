"use client";

import { useEffect, useRef } from "react";

/**
 * Follow the first pending card, including the transition to an empty queue.
 * Background changes to the map must never move the reader.
 */
export function NextAnchor({ id }: { id: string }) {
  const anchor = useRef<HTMLDivElement>(null);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current && previous.current !== id) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      anchor.current?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
    }
    previous.current = id;
  }, [id]);
  // On a phone the top bar stays in place, so the anchor stops a little lower.
  return <div ref={anchor} aria-hidden className="-mt-3 scroll-mt-[76px] md:scroll-mt-5" />;
}
