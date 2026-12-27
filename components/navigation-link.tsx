"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavigationLink({ href, children, className }: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const path = usePathname();
  const inSection = path.startsWith(`${href}/`) ||
    (href === "/opportunities" && /^\/(internhub|connect)(\/|$)/.test(path));
  return (
    <Link href={href} className={className}
      aria-current={path === href ? "page" : inSection ? "location" : undefined}>
      {children}
    </Link>
  );
}
