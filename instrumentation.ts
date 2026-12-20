import type { Instrumentation } from "next";

import { leavePageOut } from "./lib/shared/page-mark";

/** Every error a page or API route throws on the server passes through here. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  // Before any waiting, so the page can't be finished and kept first.
  leavePageOut("failed");
  const { reportError } = await import("./lib/monitoring/report");
  const digest = (error as { digest?: unknown } | null)?.digest;
  await reportError(error, {
    event: `request.${context.routeType}`,
    route: context.routePath,
    digest: typeof digest === "string" ? digest : undefined,
  });
};
