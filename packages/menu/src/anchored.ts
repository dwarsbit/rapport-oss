import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Room kept between the menu and the edges of the window. */
const EDGE = 8;

/**
 * A menu that opens at its button and shows in full, also in a dialog or a pane that cuts off
 * what sticks out: it lies in the browser's top layer, under the button or above it when there is
 * more room there. It stays where it is in the document, so the dialog around it keeps the focus
 * and its clicks. A browser without the Popover API shows it where the menu's CSS puts it.
 *
 * `anchor` holds the button and the menu. A click elsewhere and Escape call `onClose`.
 */
export function useAnchoredMenu({
  open,
  anchor,
  onClose,
  align = "start",
  gap = 4,
}: {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** The side of the button the menu lines up with. */
  align?: "start" | "end";
  gap?: number;
}): RefObject<HTMLDivElement | null> {
  const menu = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useLayoutEffect(() => {
    const element = menu.current;
    const box = anchor.current;
    if (!open || !element || !box || typeof element.showPopover !== "function") return;
    element.setAttribute("popover", "manual");
    Object.assign(element.style, { position: "fixed", inset: "auto", margin: "0" });
    element.showPopover();
    const place = () => {
      const at = box.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      const border = element.offsetHeight - element.clientHeight;
      const wanted = element.scrollHeight + border;
      const below = height - at.bottom - gap - EDGE;
      const above = at.top - gap - EDGE;
      const up = wanted > below && above > below;
      const room = Math.max(up ? above : below, 0);
      const left = align === "end" ? at.right - element.offsetWidth : at.left;
      Object.assign(element.style, {
        maxHeight: `${room}px`,
        top: `${up ? at.top - gap - Math.min(wanted, room) : at.bottom + gap}px`,
        left: `${Math.max(EDGE, Math.min(left, width - element.offsetWidth - EDGE))}px`,
      });
    };
    place();
    const onScroll = (event: Event) => {
      if (event.target !== element) place();
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, anchor, align, gap]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) close.current();
    };
    // Escape closes the menu, not the dialog around it: caught on the window, ahead of a dialog
    // that listens on the document.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close.current();
      anchor.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open, anchor]);

  return menu;
}
