/** Shows on a screen's top whether its list is scrolled: a line appears under the header. */
export function markScrolled(scroller: Element | null | undefined, within?: Element) {
  const shell = (scroller ?? within)?.closest(".phone-shell");
  const top = shell?.querySelector(":scope > .phone-top");
  top?.toggleAttribute("data-scrolled", (scroller?.scrollTop ?? 0) > 2);
}

/**
 * Watches every list of the phone screens (`.phone-scroll`) for scrolling. A scroll event
 * doesn't bubble, so one listener catches them all on their way down.
 */
export function watchScrolled(): () => void {
  const onScroll = (event: Event) => {
    const scroller = event.target;
    if (!(scroller instanceof Element) || !scroller.classList.contains("phone-scroll"))
      return;
    markScrolled(scroller);
  };
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  return () => document.removeEventListener("scroll", onScroll, { capture: true });
}
