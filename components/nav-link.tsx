"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

interface Props {
  href: string;
  className: string;
  activeClassName: string;
  children: ReactNode;
}

/**
 * A link that knows when it is the current page. Reading the path suspends on
 * routes with a dynamic segment, so the plain link is the fallback and the
 * static shell stays complete.
 */
export function NavLink(props: Props) {
  return (
    <Suspense fallback={<Plain {...props} active={false} />}>
      <Current {...props} />
    </Suspense>
  );
}

function Current(props: Props) {
  const pathname = usePathname();
  const active =
    props.href === "/" ? pathname === "/" : pathname.startsWith(props.href);
  return <Plain {...props} active={active} />;
}

function Plain({
  href,
  className,
  activeClassName,
  active,
  children,
}: Props & { active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`${className} ${active ? activeClassName : ""}`}
    >
      {children}
    </Link>
  );
}
