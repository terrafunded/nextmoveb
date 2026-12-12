"use client";

import { useState } from "react";

/**
 * The photograph of an opportunity, filling its frame. If it does not load, it
 * steps aside and the colored ground under it shows instead.
 */
export function CoverPhoto({
  src,
  alt,
  eager = false,
  position = "50% 46%",
}: {
  src: string;
  alt: string;
  /** True for the one picture at the top of a page. */
  eager?: boolean;
  /** Which part stays in view when the frame is wider or taller than the picture. */
  position?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // The pictures are served from storage as they are, so the plain element does the job.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      decoding="async"
      onError={() => setFailed(true)}
      className="absolute inset-0 -z-10 h-full w-full object-cover"
      style={{ objectPosition: position }}
    />
  );
}
