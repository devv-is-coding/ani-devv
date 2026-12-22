"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

import { startBotCheck, TURNSTILE_SITE_KEY, type BotCheck as Check } from "@/lib/auth/bot-check";

/** What a form can ask for. */
export type BotCheckHandle = Pick<Check, "token" | "renew">;

/** Cloudflare's box above the button of a form. The form gets its token through `ref`. */
export function BotCheck({ action, ref }: { action: string; ref: Ref<BotCheckHandle> }) {
  const box = useRef<HTMLDivElement>(null);
  const check = useRef<Check | null>(null);

  useImperativeHandle(ref, () => ({
    token: async () => check.current?.token(),
    renew: () => check.current?.renew(),
  }), []);

  useEffect(() => {
    if (!box.current || !TURNSTILE_SITE_KEY) return;
    const started = startBotCheck(box.current, action);
    check.current = started;
    return () => {
      started.stop();
      check.current = null;
    };
  }, [action]);

  // As high as the box will be, so the button doesn't move when it comes.
  return TURNSTILE_SITE_KEY ? <div ref={box} className="min-h-[65px]" /> : null;
}
