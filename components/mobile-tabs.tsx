import { NavLink } from "./nav-link";
import { Icon, type IconName } from "./ui/icon";

const TABS: Array<[href: string, label: string, icon: IconName]> = [
  ["/", "Home", "home"],
  ["/search", "Browse", "grid"],
  ["/schedule", "Schedule", "calendar"],
  ["/library", "My List", "bookmark"],
  ["/profile", "Profile", "user"],
];

/** Main navigation on phones, within reach of a thumb. */
export function MobileTabs() {
  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-50 border-t border-ink-800 bg-ink-950 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {TABS.map(([href, label, icon]) => (
          <li key={href}>
            <NavLink
              href={href}
              className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium text-fg-subtle"
              activeClassName="text-sakura-400!"
            >
              <Icon name={icon} />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
