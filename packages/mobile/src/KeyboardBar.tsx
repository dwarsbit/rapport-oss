import { useEffect, useState, type ReactNode } from "react";

/**
 * How far the phone's keyboard lies over the page from the foot of the screen, in CSS pixels: 0
 * while it is down, and on the iPhone, where the page ends at the keyboard (ios/Keyboard.mm).
 * Android's web view shrinks its visual viewport for the keyboard, not the page.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = typeof window === "undefined" ? undefined : window.visualViewport;
    if (!viewport) return;
    const measure = () =>
      setInset(
        Math.max(
          0,
          Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
        ),
      );
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);
  return inset;
}

/**
 * The bar that sits on top of the phone's keyboard while text is being written: block type,
 * marks, citations, undo. Its buttons keep the focus in the text, so the keyboard stays up.
 */
export function KeyboardBar({
  open,
  label,
  children,
}: {
  /** Shown while a text is focused. */
  open: boolean;
  /** What the bar is for, for screen readers: "Formatting". */
  label: string;
  children: ReactNode;
}) {
  const inset = useKeyboardInset();
  if (!open) return null;
  return (
    <div
      className="phone-keybar"
      role="toolbar"
      aria-label={label}
      style={{ bottom: inset }}
      // A press on the bar must not take the focus from the text: the bar would go away before the
      // click arrives. On the iPhone the focus moves on mousedown, also when pointerdown is stopped.
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </div>
  );
}

export function KeyboardButton({
  label,
  pressed,
  onPress,
  children,
}: {
  label: string;
  /** For marks such as bold: whether it is on where the cursor is. */
  pressed?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="phone-keybar-button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      // A finger presses as it lifts, not on the click after it: iOS makes two quick taps on
      // buttons beside each other one double tap, and sends both clicks to the first button.
      // Stopping touchend also stops that click, so a tap presses once.
      onTouchEnd={(event) => {
        event.preventDefault();
        const touch = event.changedTouches[0];
        const under = document.elementFromPoint(touch.clientX, touch.clientY);
        // A finger that slid off the button first doesn't press it.
        if (event.currentTarget.contains(under)) onPress();
      }}
      // A mouse, a keyboard or a screen reader.
      onClick={onPress}
    >
      {children}
    </button>
  );
}
