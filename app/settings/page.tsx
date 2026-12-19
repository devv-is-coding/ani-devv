import type { Metadata } from "next";

import { SettingsView } from "@/components/library/settings-view";
import { PageHeader } from "@/components/ui/section";

export const metadata: Metadata = { title: "Settings" };
export const unstable_instant = { prefetch: "static" };

export default function SettingsPage() {
  return (
    <div className="shell">
      <PageHeader title="Settings" />
      <SettingsView />
    </div>
  );
}
