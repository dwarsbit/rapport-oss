/**
 * Lets what is pressed show it. On an iPhone a page's buttons only take their pressed look
 * (`:active`) while something on the page listens for touches, so this listens, and does nothing.
 * Returns a function that stops it.
 */
export function watchTouch(): () => void {
  if (typeof document === "undefined") return () => {};
  const nothing = () => {};
  document.addEventListener("touchstart", nothing, { passive: true });
  return () => document.removeEventListener("touchstart", nothing);
}
