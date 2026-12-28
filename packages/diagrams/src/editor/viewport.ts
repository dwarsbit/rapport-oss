import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { Box, Point } from "../model";

/** How the sheet sits in its window: moved by x and y pixels, then k pixels to a unit. */
export interface View extends Point {
  k: number;
}
interface Size {
  width: number;
  height: number;
}

const LEAST = 0.1;
const MOST = 8;
const clamp = (k: number) => Math.min(MOST, Math.max(LEAST, k));

/** What floats over the sheet at the left and the bottom. */
const ROOM = { left: 84, top: 36, right: 36, bottom: 76 };
/** Kept free around what must be in view, with the dots around a shape that arrows start from. */
const EDGE = 40;
/** In a narrow window (see diagrams.css) the zoom bar floats at the top. */
const NARROW = 720;
const UNDER_BAR = 72;

/**
 * The view with all of a box in it, not larger than life, and above what covers `covered` pixels
 * at the bottom.
 */
export function viewOf(box: Box | null, { width, height }: Size, covered = 0): View {
  const top = width <= NARROW ? UNDER_BAR : ROOM.top;
  const room = {
    x: ROOM.left,
    y: top,
    width: Math.max(60, width - ROOM.left - ROOM.right),
    height: Math.max(60, height - top - Math.max(ROOM.bottom, covered)),
  };
  const middle = { x: room.x + room.width / 2, y: room.y + room.height / 2 };
  if (!box) return { ...middle, k: 1 };
  const k = clamp(
    Math.min(
      1,
      room.width / Math.max(1, box.width),
      room.height / Math.max(1, box.height),
    ),
  );
  return {
    k,
    x: Math.round(middle.x - (box.x + box.width / 2) * k),
    y: Math.round(middle.y - (box.y + box.height / 2) * k),
  };
}

export function zoomed({ x, y, k }: View, to: number, at: Point): View {
  const next = clamp(to);
  const change = next / k;
  return { k: next, x: at.x - (at.x - x) * change, y: at.y - (at.y - y) * change };
}

export interface Viewport {
  view: View;
  size: Size;
  /** The latest view, for code that runs between renders. */
  latest: RefObject<View>;
  /** The place on the sheet under a point of the window. */
  at: (event: { clientX: number; clientY: number }) => Point;
  /** What of the sheet is in view. */
  shown: () => Box;
  move: (view: View) => void;
  fit: () => void;
  /** The same, above what covers the bottom of the sheet. It gives the view it made. */
  fitAbove: (covered: number) => View;
  zoom: (to: number, at?: Point) => void;
  /**
   * Moves the sheet as little as needed to have this box in view, left of what covers `aside`
   * pixels of it at the right.
   */
  reveal: (box: Box, aside?: number) => void;
  /** The same, and zooms out when the box doesn't fit. */
  present: (box: Box, aside?: number) => void;
}

/**
 * Moving and zooming the sheet. It starts with the whole drawing in view, and after that only
 * moves when someone moves it, so what they draw doesn't slide away.
 */
export function useViewport(
  ref: RefObject<HTMLElement | null>,
  bounds: () => Box | null,
): Viewport {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const latest = useRef(view);
  const known = useRef<Size | null>(null);
  const own = useRef(bounds);
  useEffect(() => {
    own.current = bounds;
  });

  const move = useCallback((next: View) => {
    latest.current = next;
    setView(next);
  }, []);
  const fitAbove = useCallback(
    (covered: number) => {
      if (known.current) move(viewOf(own.current(), known.current, covered));
      return latest.current;
    },
    [move],
  );
  const fit = useCallback(() => void fitAbove(0), [fitAbove]);
  const zoom = useCallback(
    (to: number, at?: Point) => {
      const { width, height } = known.current ?? { width: 0, height: 0 };
      move(zoomed(latest.current, to, at ?? { x: width / 2, y: height / 2 }));
    },
    [move],
  );

  useEffect(() => {
    const stage = ref.current;
    if (!stage) return;
    const measured = ({ width, height }: Size) => {
      if (!width || !height) return;
      const first = known.current === null;
      known.current = { width, height };
      setSize(known.current);
      if (first) fit();
    };
    const watch = new ResizeObserver(([entry]) => measured(entry!.contentRect));
    watch.observe(stage);
    // React's own wheel listener can't stop the page from scrolling.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 16 : 1;
      const [dx, dy] = [event.deltaX * lines, event.deltaY * lines];
      const { x, y, k } = latest.current;
      if (event.ctrlKey || event.metaKey) {
        const rect = stage.getBoundingClientRect();
        // One notch of a mouse wheel is a step, not a leap.
        const by = Math.exp(-Math.max(-40, Math.min(40, dy)) * 0.01);
        zoom(k * by, { x: event.clientX - rect.left, y: event.clientY - rect.top });
      } else if (event.shiftKey && !dx) move({ x: x - dy, y, k });
      else move({ x: x - dx, y: y - dy, k });
    };
    stage.addEventListener("wheel", wheel, { passive: false });
    return () => {
      watch.disconnect();
      stage.removeEventListener("wheel", wheel);
    };
  }, [ref, fit, move, zoom]);

  const at = useCallback(
    (event: { clientX: number; clientY: number }): Point => {
      const rect = ref.current?.getBoundingClientRect();
      const { x, y, k } = latest.current;
      return {
        x: (event.clientX - (rect?.left ?? 0) - x) / k,
        y: (event.clientY - (rect?.top ?? 0) - y) / k,
      };
    },
    [ref],
  );
  const shown = useCallback((): Box => {
    const { x, y, k } = latest.current;
    const { width, height } = known.current ?? { width: 0, height: 0 };
    return { x: -x / k, y: -y / k, width: width / k, height: height / k };
  }, []);
  const reveal = useCallback(
    (box: Box, aside = 0) => {
      if (!known.current) return;
      const { x, y, k } = latest.current;
      const { height } = known.current;
      const width = known.current.width - aside;
      const along = (start: number, length: number, room: number, now: number) => {
        const [low, high] = [now + start * k, now + (start + length) * k];
        if (low < EDGE || length * k > room - 2 * EDGE) return now + EDGE - low;
        return high > room - EDGE ? now + room - EDGE - high : now;
      };
      const next = {
        k,
        x: along(box.x, box.width, width, x),
        y: along(box.y, box.height, height, y),
      };
      if (next.x !== x || next.y !== y) move(next);
    },
    [move],
  );
  const present = useCallback(
    (box: Box, aside = 0) => {
      if (!known.current) return;
      const { width, height } = known.current;
      const { k } = latest.current;
      const fits =
        box.width * k < width - aside - 2 * EDGE && box.height * k < height - 2 * EDGE;
      if (fits) reveal(box, aside);
      else move(viewOf(box, { width: width - aside, height }));
    },
    [move, reveal],
  );

  return useMemo(
    () => ({
      view,
      size,
      latest,
      at,
      shown,
      move,
      fit,
      fitAbove,
      zoom,
      reveal,
      present,
    }),
    [view, size, at, shown, move, fit, fitAbove, zoom, reveal, present],
  );
}
