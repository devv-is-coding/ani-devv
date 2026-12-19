import type { Metadata } from "next";

import { LibraryView } from "@/components/library/library-view";
import { PageHeader } from "@/components/ui/section";

export const metadata: Metadata = { title: "My List" };
export const unstable_instant = { prefetch: "static" };

export default function LibraryPage() {
  return (
    <div className="shell">
      <PageHeader title="My List" />
      <LibraryView />
    </div>
  );
}
