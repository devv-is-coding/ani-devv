"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { toast } from "@/components/ui/toast";
import { PLAYBACK_RATES, emptyLibrary } from "@/lib/library/logic";
import {
  deleteAccount,
  getClient,
  getLibraryState,
  renameMember,
  updateLibrary,
  updatePreferences,
  useLibraryState,
} from "@/lib/library/store";
import { supabaseConfig } from "@/lib/supabase/config";
import { MIN_PASSWORD, authMessage } from "@/lib/auth/messages";

import { LibraryGate } from "./library-gate";

export function SettingsView() {
  return (
    <LibraryGate>
      <Settings />
    </LibraryGate>
  );
}

function Settings() {
  const member = useLibraryState((s) => s.member);
  const preferences = useLibraryState((s) => s.preferences);

  return (
    <div className="max-w-2xl">
      <Group title="Playback">
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-6">
          <span>Play the next episode automatically</span>
          <input
            type="checkbox"
            className="size-5 accent-sakura-500"
            checked={preferences.autoplayNext}
            onChange={(event) => updatePreferences({ autoplayNext: event.target.checked })}
          />
        </label>
        <label className="flex min-h-11 items-center justify-between gap-6">
          <span>Playback speed</span>
          <select
            className="field w-32!"
            value={preferences.playbackRate}
            onChange={(event) => updatePreferences({ playbackRate: Number(event.target.value) })}
          >
            {PLAYBACK_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate === 1 ? "Normal" : `${rate}×`}
              </option>
            ))}
          </select>
        </label>
      </Group>

      {member ? (
        <>
          <Group title="Account">
            <p className="text-sm text-fg-muted">Signed in as {member.email}</p>
            <NameForm key={member.id} current={member.displayName} />
            <PasswordForm />
          </Group>
          <Group title="Your data">
            <ExportButton />
            <div className="border-t border-ink-800 pt-4">
              <p className="mb-3 text-sm text-fg-muted">
                Deleting your account also deletes your list, history and collections. This can&apos;t be undone.
              </p>
              <ConfirmButton
                question="Delete your account for good?"
                confirmLabel="Delete account"
                onConfirm={async () => {
                  toast(
                    (await deleteAccount())
                      ? "Your account was deleted."
                      : "Your account couldn't be deleted. Try again.",
                  );
                }}
              >
                Delete account
              </ConfirmButton>
            </div>
          </Group>
        </>
      ) : (
        <Group title="Your data">
          <p className="text-sm text-fg-muted">
            Your list is saved in this browser.
            {supabaseConfig ? (
              <>
                {" "}
                <Link href="/register" className="font-semibold text-sakura-400 underline underline-offset-4">
                  Create an account
                </Link>{" "}
                to use it on every device.
              </>
            ) : null}
          </p>
          <ExportButton />
          <ConfirmButton
            question="Remove your list, history and collections?"
            confirmLabel="Remove everything"
            onConfirm={() => {
              updateLibrary(() => emptyLibrary());
              toast("Your saved data was removed from this browser.");
            }}
          >
            Remove saved data
          </ConfirmButton>
        </Group>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-ink-800 py-8">
      <h2 className="mb-4 text-2xl font-bold">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function NameForm({ current }: { current: string }) {
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const clean = name.trim();

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        toast((await renameMember(clean)) ? "Name saved." : "Your name couldn't be saved. Try again.");
        setBusy(false);
      }}
      className="flex items-end gap-2"
    >
      <label className="grow">
        <span className="mb-1 block text-sm text-fg-muted">Display name</span>
        <input className="field" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
      </label>
      <button type="submit" disabled={busy || !clean || clean === current} className={button("secondary")}>
        Save
      </button>
    </form>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const { error } = (await (await getClient())?.auth.updateUser({ password })) ?? {
          error: null,
        };
        setBusy(false);
        if (!error) setPassword("");
        toast(error ? authMessage(error) : "Password changed.");
      }}
      className="flex items-end gap-2"
    >
      <label className="grow">
        <span className="mb-1 block text-sm text-fg-muted">New password</span>
        <input
          className="field"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <button type="submit" disabled={busy || password.length < MIN_PASSWORD} className={button("secondary")}>
        Change
      </button>
    </form>
  );
}

function ExportButton() {
  return (
    <button
      type="button"
      className={button("secondary", "sm")}
      onClick={() => {
        const { library, preferences } = getLibraryState();
        const url = URL.createObjectURL(
          new Blob([JSON.stringify({ library, preferences }, null, 2)], {
            type: "application/json",
          }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = "anidevv-library.json";
        link.click();
        URL.revokeObjectURL(url);
      }}
    >
      Download a copy
    </button>
  );
}
