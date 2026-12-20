import type { ReactNode } from "react";

/** Frame shared by the sign-in pages. */
export function AuthPage({
  title,
  intro,
  footer,
  children,
}: {
  title: string;
  intro?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-14 sm:py-20">
      <h1 className="text-4xl font-bold">{title}</h1>
      {intro ? <p className="mt-2 text-fg-muted">{intro}</p> : null}
      <div className="mt-8">{children}</div>
      {footer ? <div className="mt-8 space-y-2 text-sm text-fg-muted">{footer}</div> : null}
    </div>
  );
}

export const AUTH_LINK =
  "inline-flex min-h-8 items-center font-semibold pointer-coarse:min-h-11 text-sakura-400 underline underline-offset-4";
