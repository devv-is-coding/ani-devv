"use client";

import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { button } from "@/components/ui/button";
import { useLibraryState } from "@/lib/library/store";
import { supabaseConfig } from "@/lib/supabase/config";

/** Sign in, or the way to the profile once there is one. */
export function AccountMenu() {
  const member = useLibraryState((s) => s.member);
  const phase = useLibraryState((s) => s.phase);

  if (member || !supabaseConfig) {
    return (
      <Link
        href="/profile"
        aria-label={member ? `Profile: ${member.displayName}` : "Profile"}
        className={button("ghost", "icon")}
      >
        {member ? (
          <span className="grid size-8 place-items-center rounded-full bg-ink-700 text-sm font-bold text-fg">
            {[...member.displayName][0]?.toUpperCase()}
          </span>
        ) : (
          <Icon name="user" />
        )}
      </Link>
    );
  }
  return (
    <Link
      href="/login"
      // Keeps its space while we find out whether someone is signed in.
      className={`${button("secondary", "sm")} whitespace-nowrap ${phase === "loading" ? "invisible" : ""}`}
    >
      Sign in
    </Link>
  );
}
