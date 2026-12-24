import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** How long the pointer rests on something before its tooltip shows. */
const DELAY_MS = 450;
/** Moving on to the next button this soon after a tooltip closed shows its tooltip at once. */
const SKIP_MS = 300;
/** Between the tooltip and what it is about. */
const GAP_PX = 6;
const EDGE_PX = 8;
/** Something wider than this gets its tooltip at the pointer, not in its middle. */
const WIDE_PX = 320;

const BUBBLE_ID = "sk-tooltip";

/** A part of an SVG drawing can't have a `title` attribute, so it says `data-tooltip`. */
const TIPPED = "[title], [data-tooltip]";

interface Tip {
  text: string;
  anchor: Element;
  /** Where the tooltip's middle goes, across the window. */
  x: number;
}

/** Does it say what it is without its title? An icon button doesn't. */
function hasName(element: Element): boolean {
  return (
    element.hasAttribute("aria-label") ||
    element.hasAttribute("aria-labelledby") ||
    Boolean((element as HTMLInputElement).labels?.length) ||
    Boolean(element.textContent?.trim())
  );
}

/**
 * The titles of one element and everything around it, taken over from the browser. Each is
 * emptied while it is held, so that the browser's own tooltip stays away, and put back on
 * release. An emptied title, unlike a removed one, still shows when the app takes the title off.
 */
class Held {
  private titles = new Map<Element, string>();
  private restoreName: (() => void) | null = null;
  private observer: MutationObserver;

  constructor(
    readonly element: Element,
    onChange: () => void,
  ) {
    this.observer = new MutationObserver((records) => {
      for (const { target } of records) this.take(target as Element);
      this.observer.takeRecords();
      onChange();
    });
    for (
      let each: Element | null | undefined = element;
      each;
      each = each.parentElement?.closest("[title]")
    ) {
      this.take(each);
      this.observer.observe(each, {
        attributes: true,
        attributeFilter: ["title", "data-tooltip"],
      });
    }
    this.observer.takeRecords();
    if (this.text && !hasName(element)) {
      element.setAttribute("aria-label", this.text);
      this.restoreName = () => element.removeAttribute("aria-label");
    } else if (!element.hasAttribute("aria-describedby")) {
      element.setAttribute("aria-describedby", BUBBLE_ID);
      this.restoreName = () => element.removeAttribute("aria-describedby");
    }
  }

  get text(): string {
    return (
      this.element.getAttribute("data-tooltip") ?? this.titles.get(this.element) ?? ""
    );
  }

  private take(element: Element) {
    if (written(element)) return;
    const title = element.getAttribute("title");
    if (title === null) this.titles.delete(element);
    else {
      this.titles.set(element, title);
      if (title) element.setAttribute("title", "");
    }
  }

  release() {
    this.observer.disconnect();
    this.restoreName?.();
    for (const [element, title] of this.titles) element.setAttribute("title", title);
  }
}

/**
 * Part of a text that is being written, such as a link with a title. Its title belongs to the
 * document, and an editor could take an emptied one for an edit. Buttons in the text are the
 * app's own.
 */
function written(element: Element): boolean {
  const area = element.closest("[contenteditable]");
  if (!area || area.getAttribute("contenteditable") === "false") return false;
  return !element.closest("button");
}

/** The nearest element with a title. A frame's title is its name, not a tooltip. */
function titled(target: EventTarget | null): Element | null {
  const element = target instanceof Element ? target.closest(TIPPED) : null;
  return element && !element.matches("iframe") && !written(element) ? element : null;
}

/**
 * Shows every `title` in the app's own tooltip instead of the browser's: on buttons, on cut-off
 * names, in the editors and in the shared packages. Mount it once, near the root of the app, and
 * keep writing `title` (`data-tooltip` in a drawing). It shows for the mouse and for Tab, not for touch.
 */
export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let held: Held | null = null;
    let timer: number | undefined;
    let shown = false;
    let closedAt = -Infinity;
    let pointerX = 0;
    let tabbed = false;

    const close = () => {
      window.clearTimeout(timer);
      if (shown) closedAt = performance.now();
      shown = false;
      setTip(null);
    };
    const open = () => {
      if (!held?.text || !held.element.isConnected) return close();
      const box = held.element.getBoundingClientRect();
      const wide = box.width > WIDE_PX && !tabbed;
      shown = true;
      setTip({
        text: held.text,
        anchor: held.element,
        x: wide ? pointerX : box.left + box.width / 2,
      });
    };
    const leave = () => {
      close();
      held?.release();
      held = null;
    };
    const enter = (element: Element | null) => {
      if (element === (held?.element ?? null)) return;
      leave();
      if (!element) return;
      // The app can change a title under the pointer: "Show preview" becomes "Hide preview".
      held = new Held(element, () => shown && open());
      const soon = performance.now() - closedAt < SKIP_MS;
      timer = window.setTimeout(open, soon ? 0 : DELAY_MS);
    };

    const over = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      tabbed = false;
      pointerX = event.clientX;
      enter(titled(event.target));
    };
    const move = (event: PointerEvent) => {
      if (!shown) pointerX = event.clientX;
    };
    const out = (event: PointerEvent) => {
      // Out of the window; within it, the next pointerover follows.
      if (!event.relatedTarget) leave();
    };
    const keydown = (event: KeyboardEvent) => {
      tabbed = event.key === "Tab";
      close();
    };
    const focusin = (event: FocusEvent) => {
      if (tabbed) enter(titled(event.target));
    };
    const focusout = () => {
      if (tabbed) leave();
    };
    const scroll = (event: Event) => {
      if (held && (event.target as Node).contains(held.element)) close();
    };

    const listen = { capture: true, passive: true };
    document.addEventListener("pointerover", over, listen);
    document.addEventListener("pointermove", move, listen);
    document.addEventListener("pointerout", out, listen);
    // A press means the reader knows what it does. It comes back after the pointer has left.
    document.addEventListener("pointerdown", close, listen);
    document.addEventListener("keydown", keydown, listen);
    document.addEventListener("focusin", focusin, listen);
    document.addEventListener("focusout", focusout, listen);
    document.addEventListener("scroll", scroll, listen);
    window.addEventListener("blur", leave);
    return () => {
      leave();
      document.removeEventListener("pointerover", over, listen);
      document.removeEventListener("pointermove", move, listen);
      document.removeEventListener("pointerout", out, listen);
      document.removeEventListener("pointerdown", close, listen);
      document.removeEventListener("keydown", keydown, listen);
      document.removeEventListener("focusin", focusin, listen);
      document.removeEventListener("focusout", focusout, listen);
      document.removeEventListener("scroll", scroll, listen);
      window.removeEventListener("blur", leave);
    };
  }, []);

  useLayoutEffect(() => {
    const element = bubble.current;
    if (!tip || !element) return;
    // Over open dialogs too, which the browser draws above everything else.
    if (!element.matches(":popover-open")) element.showPopover?.();
    const anchor = tip.anchor.getBoundingClientRect();
    const { width, height } = element.getBoundingClientRect();
    const below = anchor.bottom + GAP_PX;
    const fits = below + height + EDGE_PX <= window.innerHeight;
    const top = fits ? below : Math.max(EDGE_PX, anchor.top - GAP_PX - height);
    const left = Math.min(tip.x - width / 2, window.innerWidth - width - EDGE_PX);
    element.style.top = `${top}px`;
    element.style.left = `${Math.max(EDGE_PX, left)}px`;
  }, [tip]);

  return tip ? (
    <div
      ref={bubble}
      id={BUBBLE_ID}
      role="tooltip"
      popover="manual"
      className="sk-tooltip"
    >
      {tip.text}
    </div>
  ) : null;
}
