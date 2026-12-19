import {
  ADS_DEBUG,
  ADS_ENABLED,
  PLACEMENTS,
  type AdPlacement,
} from "@/lib/ads/config";

/**
 * Reserved space for an ad, with no ad network attached.
 *
 * The box is always reserved at its configured size whether or not it fills,
 * so enabling a provider later cannot introduce layout shift. To wire a
 * network, replace the body of `AdCreative` below — pages never change.
 *
 * Whatever gets wired in must sit behind the consent gate in
 * `lib/ads/consent.ts`: read consent in a Suspense-wrapped parent and pass it
 * down, since this component is prerenderable and cannot read cookies itself.
 */
export function AdSlot({
  placement,
  className = "",
}: {
  placement: AdPlacement;
  className?: string;
}) {
  const config = PLACEMENTS[placement];
  const { size, desktopSize } = config;

  // Nothing is configured yet, so in production this renders nothing at all
  // rather than an empty gap.
  if (!ADS_ENABLED && !ADS_DEBUG) return null;

  return (
    <aside
      // Labelled per IAB/FTC disclosure norms — required once real inventory runs.
      aria-label="Advertisement"
      className={`mx-auto flex w-full items-center justify-center ${className}`}
      style={
        {
          "--slot-h": `${size.height}px`,
          "--slot-h-md": `${(desktopSize ?? size).height}px`,
        } as React.CSSProperties
      }
    >
      <div
        className="flex h-(--slot-h) w-full max-w-full items-center justify-center overflow-hidden rounded-card md:h-(--slot-h-md)"
        style={{ maxWidth: (desktopSize ?? size).width }}
      >
        {ADS_ENABLED ? <AdCreative placement={placement} /> : <AdPlaceholder />}
      </div>
    </aside>
  );
}

/**
 * Provider integration point — intentionally inert.
 *
 * Swapping in AdSense, EthicalAds, or a direct sponsor means implementing this
 * one component. Keep it a Client Component if the provider needs a script tag,
 * and keep the surrounding reserved box exactly as-is.
 */
function AdCreative({ placement }: { placement: AdPlacement }) {
  void placement;
  return null;
}

/** Dev-only outline so slot positions are visible while laying out pages. */
function AdPlaceholder() {
  return (
    <div className="flex size-full items-center justify-center rounded-card border border-dashed border-ink-700 bg-ink-900/40">
      <span className="text-[11px] uppercase tracking-widest text-fg-subtle">
        Ad slot
      </span>
    </div>
  );
}
