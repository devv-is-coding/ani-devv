import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

/**
 * Lets a plain Node script import the app's TypeScript: the `@/` alias, imports
 * without an extension, and the few parts of the language Node can't skip over.
 */
const ROOT = new URL("../", import.meta.url);
const ENDINGS = [".ts", "/index.ts"];

// Node says once per run that its own way of reading TypeScript is experimental.
const warn = process.emitWarning;
process.emitWarning = (warning, ...rest) => {
  if (!String(warning).includes("stripTypeScriptTypes")) warn.call(process, warning, ...rest);
};

registerHooks({
  resolve(specifier, context, next) {
    const fromApp = context.parentURL?.endsWith(".ts");
    const base = specifier.startsWith("@/")
      ? new URL(specifier.slice(2), ROOT)
      : fromApp && /^\.{1,2}(\/|$)/.test(specifier)
        ? new URL(specifier, context.parentURL)
        : null;
    if (!base) return next(specifier, context);
    for (const ending of ENDINGS) {
      const url = new URL(base.href.replace(/\/$/, "") + ending);
      if (existsSync(url)) return { url: url.href, shortCircuit: true };
    }
    return next(base.href, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".ts")) return next(url, context);
    const code = readFileSync(fileURLToPath(url), "utf8");
    return {
      format: "module",
      source: stripTypeScriptTypes(code, { mode: "transform" }),
      shortCircuit: true,
    };
  },
});
