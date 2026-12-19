"use client";

import { useState, type ReactNode } from "react";

import { button } from "./button";

/** For actions that can't be undone: the first press asks, the second does it. */
export function ConfirmButton({
  children,
  question,
  confirmLabel,
  onConfirm,
  disabled,
}: {
  children: ReactNode;
  question: string;
  confirmLabel: string;
  onConfirm(): void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setAsking(true)}
        className={button("danger", "sm")}
      >
        {children}
      </button>
    );
  }
  return (
    <span role="group" aria-label={question} className="inline-flex flex-wrap items-center gap-2 text-sm">
      <span>{question}</span>
      <button
        type="button"
        autoFocus
        onClick={() => setAsking(false)}
        className={button("secondary", "sm")}
      >
        Keep
      </button>
      <button
        type="button"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
        className={button("danger", "sm")}
      >
        {confirmLabel}
      </button>
    </span>
  );
}
