import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type TouchEvent,
} from "react";
import { BackLevel, useBack } from "./back";

/** One screen of a stack: `key` names it, so the same screen stays itself between renders. */
export interface StackScreen {
  key: string;
  node: ReactNode;
}

/** How long a screen takes to slide in or out, a little over mobile.css's. */
const SLIDE_MS = 360;
/** A swipe starts this close to the left edge. */
const EDGE = 24;
/** Let go this far in, or moving this fast (px/ms), it goes back; else the screen comes back. */
const FAR = 110;
const FAST = 0.5;

const still = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A screen that is drawn: one of the stack's, or one that is on its way out. */
interface Drawn extends StackScreen {
  /** Slides in. */
  entering?: boolean;
  /** Slides out, over the others; gone once it has. */
  leaving?: boolean;
  /** Left the stack under a screen that slides in; gone once that one is in. */
  covered?: boolean;
}

/**
 * The phone's screens, one over the other: the last of `screens` shows, and the ones under it
 * stay as they were, with their scroll. A screen that is added slides in from the right and one
 * that is taken away slides out. A swipe from the left edge, or Android's Back button, calls
 * `onBack`, which takes the last screen away. The first screen has nothing to go back to.
 */
export function Stack({
  screens,
  onBack,
}: {
  screens: StackScreen[];
  /** Takes the last screen off `screens`. */
  onBack: () => void;
}) {
  const level = useContext(BackLevel);
  const depth = screens.length;
  const [drawn, setDrawn] = useState<Drawn[]>(screens);
  // The screens of the render before this one, with their content as it last was.
  const before = useRef<StackScreen[]>(screens);
  // The screen that a swipe already took off the screen: it doesn't slide out once more.
  const swiped = useRef<string | null>(null);
  // That screen, until it is gone and the styles the swipe set can go too.
  const tidy = useRef<string | null>(null);

  // What is drawn follows `screens`, with the ones on their way in or out.
  const keys = screens.map((screen) => screen.key).join("\n");
  useLayoutEffect(() => {
    const was = before.current;
    const now = new Set(screens.map((screen) => screen.key));
    const had = new Set(was.map((screen) => screen.key));
    const top = screens.at(-1);
    const gone = was.filter((screen) => !now.has(screen.key));
    const moves = !still();
    const entering = Boolean(top && !had.has(top.key) && was.length > 0 && moves);
    const wasTop = was.at(-1);
    // The screen that showed slides out, unless another slides in over it.
    const leaving =
      !entering && moves && wasTop && !now.has(wasTop.key) && screens.length > 0
        ? wasTop
        : null;
    const out = swiped.current;
    swiped.current = null;
    setDrawn([
      ...(entering ? gone.map((screen) => ({ ...screen, covered: true })) : []),
      ...screens.map((screen) =>
        entering && screen.key === top?.key ? { ...screen, entering: true } : screen,
      ),
      ...(leaving && leaving.key !== out ? [{ ...leaving, leaving: true }] : []),
    ]);
    // Only when a screen came or went: its content is drawn from `screens` as it is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  useLayoutEffect(() => {
    before.current = screens;
  });

  // Once a screen is in or out, what was on its way is settled or gone, also when its animation
  // never ran (a window that isn't shown).
  const moving = drawn.some((one) => one.entering || one.leaving || one.covered);
  const settle = () =>
    setDrawn((list) =>
      list
        .filter((one) => !one.leaving && !one.covered)
        .map((one) => (one.entering ? { key: one.key, node: one.node } : one)),
    );
  useEffect(() => {
    if (!moving) return;
    const done = setTimeout(settle, SLIDE_MS);
    return () => clearTimeout(done);
  }, [moving, keys]);

  useBack(depth > 1, onBack);

  // A swipe from the left edge takes the screen along, and the one under it comes up.
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; at: number; on: boolean } | null>(null);
  const parts = () => {
    const all = host.current?.querySelectorAll<HTMLElement>(
      ":scope > .phone-stack-screen",
    );
    return { top: all?.[all.length - 1], under: all?.[all.length - 2] };
  };
  /** Puts the screen that shows `dx` px to the right, and the one under it as far up. */
  const place = (dx: number, glide: boolean) => {
    const { top, under } = parts();
    if (!top) return;
    const part = Math.min(1, Math.max(0, dx / (host.current?.clientWidth || 1)));
    const how = glide ? "" : "none";
    top.style.transition = how;
    top.style.transform = `translateX(${part * 100}%)`;
    if (!under) return;
    under.style.transition = how;
    under.style.visibility = "visible";
    under.style.transform = `translateX(${(part - 1) * 24}%)`;
    under.style.filter = `brightness(${0.93 + part * 0.07})`;
  };
  /** Back to the stack's own styles. */
  const unplace = () => {
    for (const screen of host.current?.children ?? []) screen.removeAttribute("style");
  };
  // The swiped screen is gone: the one under it shows by the stack's own styles again.
  useLayoutEffect(() => {
    if (tidy.current === null || drawn.some((one) => one.key === tidy.current)) return;
    tidy.current = null;
    unplace();
  });
  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (depth < 2 || moving || event.touches.length !== 1 || !touch) return;
    const left = host.current?.getBoundingClientRect().left ?? 0;
    if (touch.clientX - left > EDGE) return;
    // A sheet is up: the touch is the sheet's, not the screen's under it.
    if ((event.target as Element).closest?.(".phone-sheet-layer, dialog")) return;
    drag.current = {
      x: touch.clientX,
      y: touch.clientY,
      at: event.timeStamp,
      on: false,
    };
    // This stack's swipe: a stack around it doesn't go back too.
    event.stopPropagation();
  };
  const onTouchMove = (event: TouchEvent) => {
    const from = drag.current;
    const touch = event.touches[0];
    if (!from || !touch) return;
    const dx = touch.clientX - from.x;
    const dy = touch.clientY - from.y;
    if (!from.on) {
      // Up or down first: the screen scrolls, and this was no swipe back.
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx))
        return void (drag.current = null);
      if (dx < 8) return;
      from.on = true;
    }
    place(Math.max(0, dx), false);
  };
  const onTouchEnd = (event: TouchEvent) => {
    const from = drag.current;
    drag.current = null;
    if (!from?.on) return;
    const touch = event.changedTouches[0];
    const dx = Math.max(0, (touch?.clientX ?? from.x) - from.x);
    const speed = dx / Math.max(1, event.timeStamp - from.at);
    const back = event.type !== "touchcancel" && (dx > FAR || speed > FAST);
    const { top } = parts();
    if (!back || !top) {
      place(0, true);
      // Back to the stack's own styles, once it has come back.
      setTimeout(unplace, 320);
      return;
    }
    const key = top.dataset.key ?? null;
    place(host.current?.clientWidth ?? dx, true);
    setTimeout(() => {
      swiped.current = key;
      tidy.current = key;
      onBack();
      // A screen that stayed after all comes back into view.
      setTimeout(() => {
        if (tidy.current !== key) return;
        tidy.current = null;
        swiped.current = null;
        place(0, true);
        setTimeout(unplace, 320);
      }, 400);
    }, 280);
  };

  let last = drawn.length - 1;
  while (last > 0 && drawn[last]?.leaving) last -= 1;
  return (
    <BackLevel value={level + 1}>
      <div
        ref={host}
        className="phone-stack"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        {drawn.map((one, index) => {
          // Under the screen that shows: it waits where it was, and takes no touch.
          const under = index < last && !one.leaving;
          return (
            <div
              key={one.key}
              data-key={one.key}
              className="phone-stack-screen"
              data-under={under ? "" : undefined}
              data-entering={one.entering ? "" : undefined}
              data-leaving={one.leaving ? "" : undefined}
              data-first={index === 0 ? "" : undefined}
              inert={under || one.leaving}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget) settle();
              }}
            >
              {/* The content as it is now; a screen on its way out keeps its last. */}
              {screens.find((screen) => screen.key === one.key)?.node ?? one.node}
            </div>
          );
        })}
      </div>
    </BackLevel>
  );
}
