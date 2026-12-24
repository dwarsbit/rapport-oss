import type { ReactNode } from "react";
import { haptic } from "./haptics";

export interface Tab<Id extends string> {
  id: Id;
  label: string;
  icon: ReactNode;
  /** A count on the icon, such as deadlines this week; none at 0. */
  badge?: number;
}

/**
 * The bar at the foot of every phone screen: up to five tabs, each an icon over its label, the
 * open one in the app's tint. It sits above the home indicator (the safe area).
 */
export function TabBar<Id extends string>({
  tabs,
  active,
  onSelect,
  label,
}: {
  tabs: Tab<Id>[];
  active: Id;
  onSelect: (id: Id) => void;
  /** What the bar is for screen readers, such as "Views". */
  label: string;
}) {
  return (
    <nav className="phone-tabs" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className="phone-tab"
          aria-current={tab.id === active ? "page" : undefined}
          // The label first, then the count: "Deadlines, 4", not "4Deadlines".
          aria-label={tab.badge ? `${tab.label}, ${tab.badge}` : undefined}
          onClick={() => {
            if (tab.id !== active) haptic("select");
            onSelect(tab.id);
          }}
        >
          <span className="phone-tab-icon">
            {tab.icon}
            {tab.badge ? (
              <em aria-hidden>{tab.badge > 99 ? "99+" : tab.badge}</em>
            ) : null}
          </span>
          {tab.label}
        </button>
      ))}
    </nav>
  );
}
