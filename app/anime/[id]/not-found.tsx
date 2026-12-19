import Link from "next/link";

import { button } from "@/components/ui/button";

export default function AnimeNotFound() {
  return (
    <div className="shell max-w-2xl! py-24">
      <h1 className="text-4xl font-bold">We couldn&apos;t find that title</h1>
      <p className="mt-3 max-w-prose text-fg-muted">
        The link may be wrong, or the anime was removed from the database.
      </p>
      <Link href="/search" className={`${button("primary")} mt-8`}>
        Browse anime
      </Link>
    </div>
  );
}
