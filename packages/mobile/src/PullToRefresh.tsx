import { RefreshCw } from "lucide-react";
import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import { haptic } from "./haptics";

/** How far the mark has come down, in px, before letting go loads again. */
const READY = 56;
/** How far it comes down at most. */
const MOST = 92;
/** How long it turns at least, so it doesn't flash by. */
const TURNS_MS = 600;

/**
 * A list that loads again when it is pulled down from its top: a round mark comes down with the
 * finger, and turns until what it asked for is there. For a list that only changes when it is
 * asked again, such as the account's projects; a list that follows the server by itself needs
 * none.
 */
export function PullToRefresh({
  onRefresh,
  label,
  className,
  children,
}: {
  /** Loads the list again. The mark turns until it is done. */
  onRefresh: () => Promise<unknown> | void;
  /** What happens, for screen readers: "Loading your projects again…". */
  label: string;
  /** More classes for the list itself. */
  className?: string;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const from = useRef<number | null>(null);
  const pulled = useRef(0);
  const [busy, setBusy] = useState(false);

  /** Puts the mark `by` px down, turned as far as it has come. */
  const show = (by: number) => {
    const ready = by >= READY;
    if (ready && pulled.current < READY) haptic("light");
    pulled.current = by;
    const at = mark.current;
    if (!at) return;
    at.style.transition = "none";
    at.style.opacity = String(Math.min(1, by / READY));
    at.style.transform = `translateY(${by}px) rotate(${by * 3}deg)`;
    at.toggleAttribute("data-ready", ready);
  };
  /** Back to where the styles put it. */
  const rest = () => {
    pulled.current = 0;
    mark.current?.removeAttribute("style");
    mark.current?.removeAttribute("data-ready");
  };

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    from.current =
      !busy &&
      touch &&
      event.touches.length === 1 &&
      (scroller.current?.scrollTop ?? 0) <= 0
        ? touch.clientY
        : null;
  };
  const onTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (from.current === null || !touch) return;
    // Scrolled on after all: this is no pull.
    if ((scroller.current?.scrollTop ?? 0) > 0) {
      from.current = null;
      return rest();
    }
    const down = touch.clientY - from.current;
    show(down > 0 ? Math.min(MOST, down * 0.45) : 0);
  };
  const onTouchEnd = (event: TouchEvent) => {
    if (from.current === null) return;
    from.current = null;
    const far = pulled.current >= READY && event.type !== "touchcancel";
    // Let go far enough: the mark goes to where it turns, in the same frame, so it doesn't jump.
    if (far) mark.current?.setAttribute("data-busy", "");
    rest();
    if (!far) return;
    setBusy(true);
    const wait = new Promise((done) => setTimeout(done, TURNS_MS));
    void Promise.all([Promise.resolve(onRefresh()).catch(() => {}), wait]).then(() =>
      setBusy(false),
    );
  };

  return (
    <div className="phone-pull">
      <span ref={mark} className="phone-pull-mark" data-busy={busy || undefined}>
        <RefreshCw aria-hidden />
        {busy && (
          <span role="status" className="sr-only">
            {label}
          </span>
        )}
      </span>
      <div
        ref={scroller}
        className={className ? `phone-scroll ${className}` : "phone-scroll"}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        {children}
      </div>
    </div>
  );
}
