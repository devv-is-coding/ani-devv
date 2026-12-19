"use client";

import Link from "next/link";

import { button } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/library/labels";
import { signOut, useLibraryState } from "@/lib/library/store";
import { supabaseConfig } from "@/lib/supabase/config";

import { GuestNote, LibraryGate } from "./library-gate";
import { PosterGridItem } from "./poster-item";
import { Rail } from "../ui/rail";

const LINKS: Array<[string, string, IconName]> = [
  ["/library", "My List", "bookmark"],
  ["/history", "History", "clock"],
  ["/settings", "Settings", "settings"],
];

export function ProfileView() {
  return (
    <LibraryGate>
      <Profile />
    </LibraryGate>
  );
}

function Profile() {
  const member = useLibraryState((s) => s.member);
  const library = useLibraryState((s) => s.library);
  const entries = Object.values(library.entries);
  const watched = Object.values(library.progress).filter((p) => p.completed).length;
  const favorites = entries.filter((e) => e.favorite).sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-4xl font-bold sm:text-5xl">{member?.displayName ?? "Guest"}</h1>
          {member ? <p className="mt-2 text-fg-muted">{member.email}</p> : null}
        </div>
        {member ? (
          <button
            type="button"
            onClick={() =>
              signOut().catch(() => toast("Signing out didn't work. Try again."))
            }
            className={button("secondary")}
          >
            Sign out
          </button>
        ) : supabaseConfig ? (
          <div className="flex gap-2">
            <Link href="/login" className={button("secondary")}>
              Sign in
            </Link>
            <Link href="/register" className={button("primary")}>
              Create account
            </Link>
          </div>
        ) : null}
      </div>
      <GuestNote />

      <nav aria-label="Your pages">
        <ul className="grid sm:grid-cols-3 sm:gap-x-8">
          {LINKS.map(([href, label, icon]) => (
            <li key={href} className="border-t border-ink-800">
              <Link
                href={href}
                className="flex min-h-14 items-center gap-3 font-semibold hover:text-sakura-400"
              >
                <Icon name={icon} />
                {label}
                <Icon name="right" className="ml-auto size-4 text-fg-subtle" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section>
        <h2 className="mb-3 text-2xl font-bold">So far</h2>
        <dl className="max-w-md">
          {[
            ["Episodes watched", watched],
            ...STATUS_ORDER.map((status): [string, number] => [
              STATUS_LABELS[status],
              entries.filter((e) => e.status === status).length,
            ]),
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between border-t border-ink-800 py-2.5">
              <dt className="text-fg-muted">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {favorites.length > 0 ? (
        <section>
          <h2 className="mb-4 text-2xl font-bold">Favorites</h2>
          <Rail label="Favorites">
            {favorites.map(({ anime }) => (
              <li key={anime.id} className="w-36 sm:w-44">
                <PosterGridItem anime={anime} showStatus={false} />
              </li>
            ))}
          </Rail>
        </section>
      ) : null}
    </div>
  );
}
