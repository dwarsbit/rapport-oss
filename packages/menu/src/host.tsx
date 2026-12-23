import { useEffect, useRef, useSyncExternalStore } from "react";
import { editableOf, editEntries } from "./edit";
import { ContextMenu, type MenuAt, type MenuItem } from "./menu";

/** What opened a menu: a right-click, Shift+F10, the menu key or a long-press. */
export interface MenuTrigger {
  clientX: number;
  clientY: number;
  shiftKey?: boolean;
  target: EventTarget | null;
  currentTarget?: EventTarget | null;
  defaultPrevented?: boolean;
  preventDefault(): void;
  stopPropagation?(): void;
  nativeEvent?: Event;
}

export interface OpenOptions {
  /**
   * The menu is for text: it opens in fields and editable areas too. Without it, a
   * right-click in a field inside a row (a rename box) gets the text menu instead.
   */
  text?: boolean;
}

let current: MenuAt | null = null;
let returnFocus: HTMLElement | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const snapshot = () => current;

/**
 * Was the menu opened from the keyboard? Shift+F10 and the menu key send a contextmenu
 * event with no pointer, or at 0,0.
 */
function fromKeyboard(event: MenuTrigger): boolean {
  const native = (event.nativeEvent ?? event) as Partial<PointerEvent>;
  if (native.pointerType === "") return true;
  return event.clientX === 0 && event.clientY === 0;
}

/**
 * Opens the menu for a contextmenu event (or a click on a ⋯ button). The browser's own
 * menu shows instead when Shift is held, when there is nothing to show, when the
 * pointer is in a field and the menu isn't for text, or when no ContextMenuHost draws menus, as
 * in the phone apps. Returns whether the menu opened.
 */
export function openContextMenu(
  event: MenuTrigger,
  entries: MenuItem[],
  options: OpenOptions = {},
): boolean {
  if (!listeners.size) return false;
  if (event.shiftKey || !entries.some((entry) => entry !== "separator")) return false;
  if (!options.text && editableOf(event.target)) return false;
  event.preventDefault();
  event.stopPropagation?.();
  let x = event.clientX;
  let y = event.clientY;
  if (fromKeyboard(event)) {
    // Beside the row, not at the corner of the window.
    const element = (event.currentTarget ?? event.target) as Element | null;
    const box = element?.getBoundingClientRect?.();
    if (box) {
      x = box.left + Math.min(24, box.width / 2);
      y = box.bottom;
    }
  }
  showMenu({ x, y, entries });
  return true;
}

/** Opens a menu at a point, such as under a button. */
export function showMenu(menu: MenuAt) {
  if (!current) {
    const active = document.activeElement;
    returnFocus =
      active instanceof HTMLElement && active !== document.body ? active : null;
  }
  current = menu;
  emit();
}

/** Closes the menu, and gives focus back to where it was unless something took it. */
export function closeContextMenu() {
  if (!current) return;
  current = null;
  emit();
  const back = returnFocus;
  returnFocus = null;
  // Once the menu is gone and the chosen action has run: an action that moved focus keeps it.
  setTimeout(() => {
    const active = document.activeElement;
    const lost =
      !active ||
      active === document.body ||
      !active.isConnected ||
      active.closest(".sk-menu-layer") !== null;
    if (back?.isConnected && lost) back.focus({ preventScroll: true });
  }, 0);
}

/** The open menu, for tests and for code that must know. */
export const openMenu = () => current;

const LONG_PRESS_MS = 500;
const SLOP_PX = 10;

/**
 * Touch screens open the menu with a long-press. iOS sends no contextmenu event for one,
 * so the press is timed here and the event sent on its target; where the browser sends its
 * own (Android), that one counts and the timer stops.
 */
function installLongPress(): () => void {
  let timer: number | undefined;
  let start: { x: number; y: number; target: EventTarget | null } | null = null;
  let sentAt = 0;

  const stop = () => {
    window.clearTimeout(timer);
    timer = undefined;
    start = null;
  };
  const down = (event: PointerEvent) => {
    if (event.pointerType !== "touch" || !event.isPrimary) return;
    stop();
    start = { x: event.clientX, y: event.clientY, target: event.target };
    timer = window.setTimeout(() => {
      if (!start) return;
      const { x, y, target } = start;
      stop();
      sentAt = Date.now();
      target?.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          button: 2,
        }),
      );
    }, LONG_PRESS_MS);
  };
  const move = (event: PointerEvent) => {
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLOP_PX)
      stop();
  };
  const native = (event: MouseEvent) => {
    if (!event.isTrusted) return;
    if (timer !== undefined) stop();
    // The browser's own long-press menu, right after ours.
    else if (Date.now() - sentAt < 1000) event.preventDefault();
  };
  // The finger lifting after a long-press is not a click.
  const click = (event: MouseEvent) => {
    if (Date.now() - sentAt < 1000) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", stop, true);
  window.addEventListener("pointercancel", stop, true);
  window.addEventListener("contextmenu", native, true);
  window.addEventListener("click", click, true);
  return () => {
    stop();
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", stop, true);
    window.removeEventListener("pointercancel", stop, true);
    window.removeEventListener("contextmenu", native, true);
    window.removeEventListener("click", click, true);
  };
}

/**
 * Draws the open menu. Mount it once, near the root of the app. It also gives every field
 * and editable area the text menu (Cut, Copy, Paste, Select all), and opens menus with a
 * long-press on touch screens. The phone apps leave it out: a long-press there selects text and
 * opens the system's own menu.
 */
export function ContextMenuHost({
  t,
}: {
  /** The translator of a page rendered on the server; the app's own by default. */
  t?: (message: string) => string;
} = {}) {
  const menu = useSyncExternalStore(subscribe, snapshot, () => null);
  const translate = useRef(t);
  useEffect(() => {
    translate.current = t;
  });

  useEffect(() => {
    const stopLongPress = installLongPress();
    // A field that no one else gave a menu gets the text menu.
    const text = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      openContextMenu(event, editEntries(event.target, translate.current), {
        text: true,
      });
    };
    window.addEventListener("contextmenu", text);
    return () => {
      stopLongPress();
      window.removeEventListener("contextmenu", text);
    };
  }, []);

  return menu ? <ContextMenu menu={menu} onClose={closeContextMenu} /> : null;
}
