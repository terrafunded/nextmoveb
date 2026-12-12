"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Reloads the page's data every few seconds while the engine is writing
 * something the member is waiting for, so it appears without a manual reload.
 */
export function AutoRefresh({ active, everyMs = 7000, times = 30 }: {
  active: boolean;
  everyMs?: number;
  /** Stops after this many tries, so a stuck job cannot keep a page polling. */
  times?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let left = times;
    const timer = setInterval(() => {
      left -= 1;
      if (left < 0) return clearInterval(timer);
      router.refresh();
    }, everyMs);
    return () => clearInterval(timer);
  }, [active, everyMs, times, router]);
  return null;
}
