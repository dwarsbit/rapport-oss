import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { markScrolled } from "./scrolled";

/**
 * The views of a screen's tabs, one over the other: the open one shows and the others wait as
 * they were, with their scroll, so coming back to a tab finds it as you left it. A view is drawn
 * the first time its tab is opened. Switching fades from one to the other.
 */
export function TabViews<Id extends string>({
  active,
  views,
}: {
  active: Id;
  /** What each tab shows; called for the tabs opened so far. */
  views: Record<Id, () => ReactNode>;
}) {
  const [opened, setOpened] = useState<Id[]>([active]);
  if (!opened.includes(active)) setOpened([...opened, active]);
  // The line under the header is the open view's: is its list scrolled?
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const view = host.current?.querySelector(":scope > .phone-tabview[data-open]");
    if (view) markScrolled(view.querySelector(".phone-scroll"), view);
  }, [active]);
  return (
    <div ref={host} className="phone-tabviews">
      {opened
        .filter((id) => id in views)
        .map((id) => (
          <div
            key={id}
            className="phone-tabview"
            data-open={id === active ? "" : undefined}
            inert={id !== active}
          >
            {views[id]()}
          </div>
        ))}
    </div>
  );
}
