/**
 * Looking at covers: whether there really is a picture, and which color a card uses
 * as its accent.
 *
 * The image library comes with Next.js. Where it isn't installed, covers keep no
 * color and cards use their usual fallback.
 */
interface Sharp {
  (input: Buffer): {
    resize(width: number, height: number, options: object): {
      removeAlpha(): { raw(): { toBuffer(): Promise<Buffer> } };
      greyscale(): { raw(): { toBuffer(): Promise<Buffer> } };
    };
  };
}

export async function loadSharp(): Promise<Sharp | null> {
  try {
    const name = "sharp";
    return ((await import(name)) as { default: Sharp }).default;
  } catch {
    return null;
  }
}

/**
 * The strongest color in some RGB pixels, as "#rrggbb". Lively colors count more,
 * because the most common one on a cover is usually black, white or skin.
 */
export function accentOf(pixels: Uint8Array): string | null {
  const groups = new Map<number, { weight: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 2 < pixels.length; i += 3) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const light = (max + min) / 510;
    const strength = max === 0 ? 0 : (max - min) / max;
    const weight = strength ** 2 * Math.max(0, 1 - Math.abs(light - 0.55) * 1.8) + 0.002;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const group = groups.get(key) ?? { weight: 0, r: 0, g: 0, b: 0 };
    group.weight += weight;
    group.r += r * weight;
    group.g += g * weight;
    group.b += b * weight;
    groups.set(key, group);
  }
  let best: { weight: number; r: number; g: number; b: number } | null = null;
  for (const group of groups.values()) if (!best || group.weight > best.weight) best = group;
  if (!best) return null;
  const hex = (sum: number) => Math.round(sum / best.weight).toString(16).padStart(2, "0");
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}

/**
 * Kitsu's picture that says "Image Missing!", as the brightness of 6 by 9 squares. Its
 * moderators put it on pages without artwork, so its address looks like any other.
 */
const MISSING = [
  253, 249, 247, 246, 244, 248, 249, 246, 245, 244, 239, 241, 220, 209, 209, 206, 209, 211,
  223, 216, 216, 217, 216, 225, 230, 232, 234, 232, 228, 242, 244, 245, 250, 248, 236, 244,
  248, 251, 248, 248, 246, 241, 239, 236, 241, 238, 238, 240, 244, 233, 247, 241, 234, 242,
];
/** The same picture in another size differs by less than 1, real covers by more than 10. */
const SAME = 4;

export function saysMissing(squares: Uint8Array): boolean {
  if (squares.length !== MISSING.length) return false;
  const difference = MISSING.reduce((sum, value, i) => sum + Math.abs(value - squares[i]), 0);
  return difference / MISSING.length < SAME;
}

/**
 * What a cover really is. "refused" when there is no picture behind the address, or
 * one that only says so. Throws when it can't be known now: a server that is down, or
 * refuses us, says nothing about the picture.
 */
export async function readCover(
  sharp: Sharp,
  url: string,
): Promise<{ color: string | null } | "refused"> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404 || response.status === 410) return "refused";
    throw new Error(`${new URL(url).host} answered ${response.status}`);
  }
  const image = Buffer.from(await response.arrayBuffer());
  let pixels: Buffer;
  let squares: Buffer;
  try {
    pixels = await sharp(image).resize(48, 72, { fit: "cover" }).removeAlpha().raw().toBuffer();
    squares = await sharp(image).resize(6, 9, { fit: "fill" }).greyscale().raw().toBuffer();
  } catch {
    // Not a picture, whatever the address promised.
    return "refused";
  }
  return saysMissing(squares) ? "refused" : { color: accentOf(pixels) };
}
