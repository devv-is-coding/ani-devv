import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import ts from "typescript";

/**
 * Loads app modules that Node can't run by itself: the `@/` alias, imports
 * without an extension, and JSX. Every call gets fresh copies, so a module that
 * reads a setting when it loads can be tested with the setting on and off.
 */
const ROOT = new URL("../", import.meta.url);
const ENDINGS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

/** These only work inside a running Next.js server. */
const NEXT_STUBS = {
  "next/cache": "export const cacheLife = () => {}; export const cacheTag = () => {};",
  "next/server": `
    export const connection = async () => {};
    export const NextResponse = { redirect: (url, status = 307) => Response.redirect(url, status) };`,
  "next/navigation": `
    export const useRouter = () => ({ push() {} });
    export const usePathname = () => "/";
    export const notFound = () => { throw new Error("notFound"); };`,
  // The real one. Node would give its whole CommonJS module as the default export.
  "next/image": `
    export default globalThis.nextImage.default;
    export const getImageProps = globalThis.nextImage.getImageProps;`,
};

/**
 * Node 22 can fail on a CommonJS module that two imports reach at the same time.
 * Loading these once, the ordinary way, keeps that from happening.
 */
const require = createRequire(import.meta.url);
for (const name of ["react", "react/jsx-runtime", "react-dom", "next/link"]) {
  require(name);
}
globalThis.nextImage = require("next/image");

const stubsFor = new Map();

registerHooks({
  resolve(specifier, context, next) {
    const load = URL.parse(context.parentURL ?? "")?.searchParams.get("load");
    if (!load) return next(specifier, context);

    const stub = stubsFor.get(load)[specifier];
    if (stub) {
      return { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true };
    }
    if (specifier.startsWith("next/")) return next(`${specifier}.js`, context);

    const base = specifier.startsWith("@/")
      ? new URL(specifier.slice(2), ROOT)
      : /^\.{1,2}(\/|$)/.test(specifier)
        ? new URL(specifier, context.parentURL)
        : null;
    if (!base) return next(specifier, context);
    if (/\.mjs$/.test(base.pathname)) return next(base.href.split("?")[0], context);
    for (const ending of ENDINGS) {
      const url = new URL(base.href.split("?")[0].replace(/\/$/, "") + ending);
      if (/\.tsx?$/.test(url.pathname) && existsSync(url)) {
        return { url: `${url.href}?load=${load}`, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!/\.tsx?\?load=/.test(url)) return next(url, context);
    const file = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      fileName: file,
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

/**
 * `path` starts at the project root. `env` applies only while the module loads.
 * `stubs` maps an import, as written in the app, to replacement source code.
 */
export async function loadApp(path, { env = {}, stubs = {} } = {}) {
  const load = String(stubsFor.size + 1);
  stubsFor.set(load, { ...NEXT_STUBS, ...stubs });
  const before = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  const apply = (values) => {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  apply(env);
  try {
    return await import(`${new URL(path, ROOT).href}?load=${load}`);
  } finally {
    apply(before);
  }
}
