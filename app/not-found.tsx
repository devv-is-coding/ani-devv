import Link from "next/link";

import { button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="shell max-w-2xl! py-24">
      <h1 className="text-4xl font-bold">There&apos;s nothing at this address</h1>
      <p className="mt-3 max-w-prose text-fg-muted">
        The link may be wrong, or the page was removed.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/search" className={button("primary")}>
          Browse anime
        </Link>
        <Link href="/" className={button("secondary")}>
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
