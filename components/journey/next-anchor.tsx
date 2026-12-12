"use client";

import { useEffect, useRef } from "react";

/**
 * Marks where the page should come to rest after the member keeps or passes on
 * a card: the top of the map when there is one, so they see their threads being
 * drawn with the next card right under it, or the top of the next card.
 * `id` is anything that changes when they react.
 */
export function NextAnchor({
  id,
  className = "-mt-3 scroll-mt-[76px] md:scroll-mt-5",
}: {
  id: string;
  className?: string;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current && previous.current !== id) {
      anchor.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    previous.current = id;
  }, [id]);
  // On a phone the top bar stays in place, so the anchor stops a little lower.
  return <div ref={anchor} aria-hidden className={className} />;
}
