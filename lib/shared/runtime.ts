/**
 * True on Cloudflare Workers. There a promise can only settle in the request that
 * made it, and whatever a request started stops when it ends. So requests must
 * not share a queue, a timer or an answer that is still on its way: the others
 * would wait forever. Plain values, such as counts, can still be shared.
 */
export const REQUESTS_ARE_ISOLATED = globalThis.navigator?.userAgent === "Cloudflare-Workers";
