# UI and design

Dark only: a blue-violet "after midnight" base with sakura pink and cyber cyan accents.

These rules win over a design skill's defaults. `design-taste-frontend` advises against glow, badges, neon and small label text; here they are part of the existing look. Change the identity only when the user asks for a redesign.

## Styling

- Tailwind v4 is configured in `app/globals.css`; there is no `tailwind.config.js`. Add tokens in `@theme`, in `oklch`.
- Use the tokens (`ink-*`, `fg`, `fg-muted`, `fg-subtle`, `sakura-*`, `cyber-*`, `iris-*`, `airing`, `warn`), not raw colors or Tailwind's default palette.
- Reuse what exists before adding more: `.glass`, `.rule-accent`, `.text-gradient`, `.rail`, `.accent-glow`, `.shimmer`, and `Badge` and `Section` in `components/ui/`.
- Cards and detail pages set `--accent` from the cover's main color. Keep a fallback for covers without one.
- Fonts: `font-display` for headings, the default sans for text, `font-jp` for Japanese.

## Layout

- Design for phones first. Check 390px and 1280px wide.
- Skeletons match the size of what they replace, so nothing moves when content loads.
- Give images a size, or `fill` with `sizes`. Load only first-row covers eagerly.

## Accessibility

- Keep the visible focus outline and the skip link.
- Decorative images and symbols get `alt=""` or `aria-hidden="true"`. Links that open a new tab say so to screen readers and use `rel="noopener noreferrer"`.
- Motion respects `prefers-reduced-motion`; `globals.css` already handles this for CSS.

## Copy

- Plain and short. Errors say what happened and what to do next.
- Show the English title first, then romaji or native, through `displayTitle` and `secondaryTitle`.
- Never state a number the API doesn't reliably provide.
