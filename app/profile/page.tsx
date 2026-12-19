import type { Metadata } from "next";

import { ProfileView } from "@/components/library/profile-view";

export const metadata: Metadata = { title: "Profile" };
export const unstable_instant = { prefetch: "static" };

export default function ProfilePage() {
  return (
    <div className="shell pt-8 sm:pt-12">
      <ProfileView />
    </div>
  );
}
