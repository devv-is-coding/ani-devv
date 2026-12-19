import type { Metadata } from "next";

import { HistoryView } from "@/components/library/history-view";
import { PageHeader } from "@/components/ui/section";

export const metadata: Metadata = { title: "History" };
export const unstable_instant = { prefetch: "static" };

export default function HistoryPage() {
  return (
    <div className="shell">
      <PageHeader title="History" />
      <HistoryView />
    </div>
  );
}
