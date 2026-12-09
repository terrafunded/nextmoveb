"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Sidebar and tab-bar link that knows whether it is the current section. */
export function NavLink({
  href,
  match,
  className = "nav",
  activeClassName = "on",
  style,
  children,
}: {
  href: string;
  /** Path prefixes that count as this section. Defaults to the href itself. */
  match?: string[];
  className?: string;
  activeClassName?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const prefixes = match ?? [href];
  const active = prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return (
    <Link
      href={href}
      className={active ? `${className} ${activeClassName}` : className}
      aria-current={active ? "page" : undefined}
      data-active={active ? "true" : undefined}
      style={style}
    >
      {children}
    </Link>
  );
}
