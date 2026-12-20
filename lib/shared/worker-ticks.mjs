/**
 * Makes `process.nextTick` wait for other microtasks on Cloudflare Workers, as in Node.
 *
 * While Next.js refreshes a prerendered page it runs every waiting `setImmediate` before
 * the next timer, and uses a tick to know when no more are coming. On Workers a tick is
 * one more microtask and comes too early. The last piece of the page is then lost, Next.js
 * waits for it forever, and the home and genre pages stay as they were when they were built.
 *
 * Next.js takes the functions it builds on from this global when they are there, so this
 * has to load before it: see worker.mjs. It can go once OpenNext supports Cache Components:
 * https://github.com/opennextjs/opennextjs-cloudflare/pull/1318
 */

/** Nothing says when the queue is empty. React's chains are a few steps long. */
const STEPS = 100;

/** @param {(...args: unknown[]) => void} callback @param {unknown[]} args */
function nextTick(callback, ...args) {
  let left = STEPS;
  const step = () => {
    if (left-- > 0) queueMicrotask(step);
    else callback(...args);
  };
  queueMicrotask(step);
}

/** @type {Record<symbol, unknown>} */ (globalThis)[Symbol.for("next.fast-set-immediate.originals")] = {
  setImmediate: globalThis.setImmediate,
  clearImmediate: globalThis.clearImmediate,
  nextTick,
};
