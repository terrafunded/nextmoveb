"use client";

import { useEffect, useRef } from "react";

/**
 * Sits just above the card the member reacts to. When they keep or pass on one
 * and the next takes its place, the page moves back to the top of the new card,
 * so they start reading it from its title and not from its last lines.
 */
export function NextAnchor({ id }: { id: string }) {
  const anchor = useRef<HTMLDivElement>(null);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current && previous.current !== id) {
      anchor.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    previous.current = id;
  }, [id]);
  return <div ref={anchor} aria-hidden className="-mt-4 scroll-mt-4" />;
}
