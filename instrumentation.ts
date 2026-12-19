import type { Instrumentation } from "next";

/** Every error a page or API route throws on the server passes through here. */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  const { reportError } = await import("./lib/monitoring/report");
  const digest = (error as { digest?: unknown } | null)?.digest;
  await reportError(error, {
    event: `request.${context.routeType}`,
    route: context.routePath,
    digest: typeof digest === "string" ? digest : undefined,
  });
};
