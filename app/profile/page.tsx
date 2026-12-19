import type { Metadata } from "next";

import { ProfileView } from "@/components/library/profile-view";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };
export const instant = true;

export default function ProfilePage() {
  return (
    <div className="shell pt-8 sm:pt-12">
      <ProfileView />
    </div>
  );
}
