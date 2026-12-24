import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { isDiagramPath } from "./svg";

const watchTheme = (changed: () => void) => {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
};

/** Whether the app is in dark mode, which it says with a class on the page. */
export function useDark(): boolean {
  return useSyncExternalStore(
    watchTheme,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}

/**
 * The address to show a picture at. A diagram where the page is dark gets its dark colors: a
 * print view or a slide that stays light keeps the light ones, so `shownIn` is asked, not the
 * app. Every other picture, and a diagram that can't be read, keeps its own address. `darken`
 * does the same for pictures that were drawn elsewhere.
 */
export function useDiagramPicture(
  path: string,
  address: string | null | undefined,
  shownIn: RefObject<Element | null>,
  darken?: (svg: string) => string | null,
): string | null | undefined {
  const dark = useDark() && (darken !== undefined || isDiagramPath(path));
  const [shown, setShown] = useState<{ of: string; address: string } | null>(null);
  useEffect(() => {
    if (!dark || !address || !shownIn.current) return;
    if (!/dark/.test(getComputedStyle(shownIn.current).colorScheme)) return;
    let made: string | null = null;
    let gone = false;
    fetch(address)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.text();
      })
      .then(async (svg) => {
        // Only a page that shows a diagram in the dark needs the code that draws one.
        const inDark = darken ?? (await import("./picture")).inDark;
        const dark = gone ? null : await inDark(svg);
        if (!dark || gone) return;
        made = URL.createObjectURL(new Blob([dark], { type: "image/svg+xml" }));
        setShown({ of: address, address: made });
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [dark, address, shownIn, darken]);
  return dark && shown && shown.of === address ? shown.address : address;
}
