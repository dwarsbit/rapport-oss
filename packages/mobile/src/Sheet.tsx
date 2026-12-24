import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type TouchEvent,
} from "react";
import { t } from "@scholarkit/i18n";
import { useBack } from "./back";

/** Let go this far down, or moving this fast (px/ms), the sheet closes; else it comes back. */
const FAR = 90;
const FAST = 0.6;
/** How long the sheet takes to slide away, a little over mobile.css's. */
const LEAVE_MS = 300;

const still = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Lets a sheet that was closed slide away: a picture of it, as it stood, goes down over the
 * screen and is gone. The sheet itself is closed at once, so nothing waits for the motion.
 */
function slideAway(layer: HTMLElement) {
  if (still()) return;
  const ghost = layer.cloneNode(true) as HTMLElement;
  // Only a picture: nothing in it is a dialog, a label or a field to a screen reader or a tap.
  for (const part of [ghost, ...ghost.querySelectorAll("*")])
    for (const name of ["id", "role", "aria-modal", "aria-labelledby", "autofocus"])
      part.removeAttribute(name);
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("data-leaving", "");
  ghost.inert = true;
  document.body.append(ghost);
  const from = layer.querySelector(".phone-sheet-body");
  const body = ghost.querySelector(".phone-sheet-body");
  if (from && body) body.scrollTop = from.scrollTop;
  setTimeout(() => ghost.remove(), LEAVE_MS);
}

/**
 * A sheet that slides up from the foot of the screen, the phone's dialog: a title, what it asks
 * and its buttons. Tapping outside it, the close button, dragging its handle down, Android's
 * Back button or Escape (a keyboard) closes it, and it slides away. It stays above the keyboard
 * and the home indicator.
 */
export function Sheet({
  title,
  onClose,
  action,
  closeLabel,
  question,
  children,
}: {
  title: string;
  onClose: () => void;
  /** A button at the head's end, such as Save. */
  action?: ReactNode;
  /** The close button's words, where there is nothing left to cancel. */
  closeLabel?: string;
  /** A question with its answers as buttons: the title large, and no Cancel beside it. */
  question?: boolean;
  children: ReactNode;
}) {
  const heading = useId();
  const sheet = useRef<HTMLDivElement>(null);

  // An app's own dialog (Waypoint's Settings) is above everything on the page and keeps the rest
  // from being tapped. A sheet that opens from one is a dialog too, so it is above that.
  const over = useRef<HTMLDialogElement>(null);
  const [aboveDialog] = useState(() => document.querySelector("dialog[open]") !== null);
  useLayoutEffect(() => {
    if (over.current && !over.current.open) over.current.showModal();
  }, []);

  // The latest onClose, so a new one each render doesn't move the focus back to the sheet.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useBack(true, () => close.current(), true);

  // Closed, however that came about: it slides away. Not over an app's own dialog, where a
  // picture of it would be under that dialog.
  const layer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const shown = layer.current;
    return () => {
      if (shown) slideAway(shown);
    };
  }, []);

  // The handle takes the sheet along, down only, and the screen behind comes back with it.
  const drag = useRef<{ y: number; at: number } | null>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const place = (dy: number | null) => {
    const box = sheet.current;
    if (!box) return;
    box.style.transition = dy === null ? "" : "none";
    box.style.transform = dy ? `translateY(${dy}px)` : "";
    if (!scrim.current) return;
    scrim.current.style.transition = dy === null ? "" : "none";
    scrim.current.style.opacity = dy ? String(Math.max(0.15, 1 - dy / 420)) : "";
  };
  const onDragStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (event.touches.length === 1 && touch)
      drag.current = { y: touch.clientY, at: event.timeStamp };
  };
  const onDragMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (drag.current && touch) place(Math.max(0, touch.clientY - drag.current.y));
  };
  const onDragEnd = (event: TouchEvent) => {
    const from = drag.current;
    drag.current = null;
    if (!from) return;
    const dy = Math.max(0, (event.changedTouches[0]?.clientY ?? from.y) - from.y);
    const speed = dy / Math.max(1, event.timeStamp - from.at);
    if (event.type !== "touchcancel" && (dy > FAR || (dy > 24 && speed > FAST)))
      // It slides on from where it was let go.
      return onClose();
    place(null);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    window.addEventListener("keydown", onKey);
    // Focus moves into the sheet, and back where it was once the sheet closes.
    const before = document.activeElement as HTMLElement | null;
    // A field that took the focus itself (autoFocus) keeps it.
    if (!sheet.current?.contains(document.activeElement)) sheet.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);

  const content = (
    <>
      <div ref={scrim} className="phone-scrim" onClick={onClose} />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        tabIndex={-1}
        className="phone-sheet"
      >
        <div
          className="phone-grab"
          aria-hidden
          onTouchStart={onDragStart}
          onTouchMove={onDragMove}
          onTouchEnd={onDragEnd}
          onTouchCancel={onDragEnd}
        />
        {question ? (
          <h2 id={heading} className="phone-sheet-question">
            {title}
          </h2>
        ) : (
          <div className="phone-sheet-head">
            <button type="button" className="phone-link" onClick={onClose}>
              {closeLabel ?? t("Cancel")}
            </button>
            <h2 id={heading}>{title}</h2>
            <span className="phone-sheet-action">{action}</span>
          </div>
        )}
        <div className="phone-sheet-body">{children}</div>
      </div>
    </>
  );
  return aboveDialog ? (
    <dialog
      ref={over}
      className="phone-sheet-layer"
      role="presentation"
      // Escape closes it through onClose, above.
      onCancel={(event) => event.preventDefault()}
      onClose={onClose}
    >
      {content}
    </dialog>
  ) : (
    <div ref={layer} className="phone-sheet-layer">
      {content}
    </div>
  );
}
