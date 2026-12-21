# UI and design

Dark only: a near-black violet "after midnight" base. Sakura pink marks actions and the current choice, green means on air, amber is a score. Artwork is the brightest thing on the page.

These rules win over a design skill's defaults. No gradient text, glass panels, glow, or small labels above headings. Change the identity only when the user asks for a redesign.

## Styling

- Tailwind v4 is configured in `app/globals.css`; there is no `tailwind.config.js`. Add tokens in `@theme`, in `oklch`.
- Use the tokens (`ink-*`, `fg`, `fg-muted`, `fg-subtle`, `sakura-*`, `airing`, `warn`, `danger`; `cyber-400` is only the focus outline), not raw colors or Tailwind's default palette.
- Reuse what exists before adding more: `.shell` (page width), `.field`, `.shimmer`, and `button()`, `Icon`, `Rail`, `Section`, `EmptyState`, `ConfirmButton` and `toast()` in `components/ui/`.
- Cards set `--accent` from the cover's main color. Keep a fallback for covers without one.
- One typeface, Archivo: narrow for headings (`font-display`, `h1`, `h2`), normal for text. `font-jp` for Japanese, which uses the device's own font to keep pages light.

## Layout

- Design for phones first. Check 390px and 1280px wide.
- Skeletons match the size of what they replace, so nothing moves when content loads.
- Give images a size, or `fill` with `sizes`. Load only first-row covers eagerly.

## Accessibility

- Keep the visible focus outline and the skip link.
- Decorative images and symbols get `alt=""` or `aria-hidden="true"`. Links that open a new tab say so to screen readers and use `rel="noopener noreferrer"`.
- Motion respects `prefers-reduced-motion`; `globals.css` already handles this for CSS.
- Advertising stays off when rejected and turns on after 30 minutes without a choice; keep both choices available and disclose the timeout.

## Copy

- Plain and short. Errors say what happened and what to do next.
- Show the English title first, then romaji or native, through `displayTitle` and `secondaryTitle`.
- Never state a number the API doesn't reliably provide.
