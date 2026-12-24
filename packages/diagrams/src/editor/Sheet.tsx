import { t } from "@scholarkit/i18n";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { boxOfCell, cellAt, nearestCell, sameCell, type Cell } from "../grid";
import {
  distance,
  grown,
  holds,
  isLevel,
  middle,
  OUT,
  pathData,
  pathOf,
  touches,
} from "../geometry";
import { labelAt, labelsOf, paperOf, roomOfLabels } from "../labels";
import {
  hasGrid,
  isArrow,
  isPicture,
  isShape,
  onShape,
  SIDES,
  type Arrow,
  type Box,
  type PictureShape,
  type Point,
  type Shape,
} from "../model";
import { drawnArrow, shapeMarks, shapesOf } from "../scene";
import { onSide, targetPath, textIn } from "../shapes";
import { lengthOf, pointAt } from "../route";
import { boxOfItems, unitOf } from "./arrange";
import type { Commands } from "./commands";
import { CropFrame } from "./CropFrame";
import type { Corner, Drag, Gestures, Hint } from "./gestures";
import { addsAt, GridLines, GridTools } from "./GridTools";
import { ItemView, Marks } from "./Marks";
import type { EditorState } from "./store";
import type { Viewport } from "./viewport";

/** How far, in pixels, a press moves before it is a drag. */
const FAR = 4;
/** Between a shape and its frame of handles, and between that and its dots. */
const AROUND = 6;
const DOTS = 22;

/** The sheet: the drawing, and what you see and grab around what is selected. */
export function Sheet({
  stage,
  state,
  viewport,
  gestures,
  commands,
  hint,
  dark,
  panning,
  dragging,
  setDragging,
  children,
  onKeyDown,
  onKeyUp,
  onBlur,
  onContextMenu,
}: {
  stage: RefObject<HTMLDivElement | null>;
  state: EditorState;
  viewport: Viewport;
  gestures: Gestures;
  commands: Commands;
  hint: Hint;
  dark: boolean;
  /** The space bar is down: a drag moves the sheet. */
  panning: boolean;
  dragging: boolean;
  setDragging: (now: boolean) => void;
  children: ReactNode;
} & Pick<ComponentProps<"div">, "onKeyDown" | "onKeyUp" | "onBlur" | "onContextMenu">) {
  const { drawing, tool, editing, guides } = state;
  const { view, at } = viewport;
  const shapes = shapesOf(drawing);
  const [over, setOver] = useState<string | null>(null);
  /** The cell under the pointer, in the shape that is selected. */
  const [spot, setSpot] = useState<Cell | null>(null);
  const [first] = drawing.items.filter(({ id }) => state.selected.has(id));
  const gridded =
    state.selected.size === 1 && first && hasGrid(first) && tool === "select"
      ? first
      : null;
  /** Someone came here with the Tab key, and has to see where they are. */
  const [ring, setRing] = useState(false);
  const { track, fingers } = useDrag(viewport, setDragging);

  const hand = tool === "hand" || panning;
  const pan = (event: ReactPointerEvent) => {
    const start = { x: event.clientX, y: event.clientY };
    const from = viewport.latest.current;
    track(event, {
      raw: (now) =>
        viewport.move({
          ...from,
          x: from.x + now.clientX - start.x,
          y: from.y + now.clientY - start.y,
        }),
    });
  };
  const drag = (event: ReactPointerEvent, started: Drag) => {
    event.stopPropagation();
    track(event, { ...started, cancel: started.cancel ?? gestures.cancel });
  };

  const down = (event: ReactPointerEvent) => {
    setRing(false);
    if (fingers(event)) return;
    if (event.button === 1 || (event.button === 0 && hand)) {
      event.preventDefault();
      return pan(event);
    }
    if (event.button !== 0) return;
    // The page would select text, and take the keyboard away from the sheet.
    event.preventDefault();
    commands.doneTyping();
    stage.current?.focus({ preventScroll: true });
    // This press was for closing the frame.
    if (state.crop) return;
    const point = at(event);
    const label = gestures.labelUnder(point);
    if (label && !event.shiftKey && (tool === "select" || tool === "label"))
      return drag(event, gestures.label(label, point));
    if (tool === "label") {
      const [picture] = state.drawing.items.filter(({ id }) => state.selected.has(id));
      if (picture && isPicture(picture) && holds(picture, point)) {
        // The second press of a double-click is for the same spot.
        if (event.detail < 2) drag(event, gestures.labelSpot());
        return;
      }
      commands.labelSpots();
    } else if (tool === "arrow") return drag(event, gestures.arrow(point, event));
    else if (tool !== "select" && tool !== "hand")
      return drag(event, gestures.draw(tool, point, event));
    const item = gestures.under(point);
    drag(
      event,
      item ? gestures.press(item, point, event) : gestures.select(point, event),
    );
  };

  const open = (event: { clientX: number; clientY: number }) => {
    if (tool !== "select") return;
    const point = at(event);
    const item = gestures.under(point);
    if (!item) return gestures.write(point);
    const unit = unitOf(drawing, item.id, state.inside);
    // A double-click goes one level into a group; on a single item, it is for its text.
    if (unit.group) {
      const next = unitOf(drawing, item.id, unit.group);
      commands.enter(next.ids, unit.group);
      return;
    }
    const label = isPicture(item) ? labelAt(item, point, 0) : null;
    if (label) commands.type(item.id, null, label.index);
    else if (isPicture(item) && holds(item, point)) commands.crop(item.id);
    // Below a picture is its caption.
    else commands.type(item.id, null, hasGrid(item) ? nearestCell(item, point) : null);
  };

  const step = view.k < 0.35 ? 80 : view.k < 0.7 ? 40 : 20;
  const cursor =
    dragging && hand
      ? "grabbing"
      : hand
        ? "grab"
        : tool !== "select"
          ? "crosshair"
          : over
            ? "move"
            : undefined;
  return (
    <div
      ref={stage}
      className="sk-figure-stage"
      tabIndex={0}
      role="application"
      aria-label={t("Drawing")}
      data-dragging={dragging || undefined}
      style={{
        cursor,
        backgroundPosition: `${view.x}px ${view.y}px`,
        backgroundSize: `${step * view.k}px ${step * view.k}px`,
      }}
      data-ring={ring || undefined}
      onKeyDown={onKeyDown}
      onKeyUp={(event) => {
        if (event.key === "Tab") setRing(true);
        onKeyUp?.(event);
      }}
      onBlur={(event) => {
        setRing(false);
        onBlur?.(event);
      }}
      onContextMenu={onContextMenu}
      onPointerDown={down}
      onDoubleClick={open}
      onPointerMove={(event) => {
        if (event.buttons || event.pointerType === "touch") return;
        const point = at(event);
        setOver(
          tool === "select"
            ? (gestures.under(point)?.id ?? null)
            : tool === "arrow"
              ? (gestures.target(point)?.id ?? null)
              : null,
        );
        if (!gridded) return;
        // A little outside too: that is where the grips are.
        const { x, y, width, height } = gridded;
        const near = GRIPS / view.k;
        const inside = {
          x: point.x < x && point.x > x - near ? x : point.x,
          y: point.y < y && point.y > y - near ? y : point.y,
        };
        const found =
          inside.x <= x + width && inside.y <= y + height
            ? cellAt(gridded, inside)
            : null;
        // Above the first row is its title, and the grips of the columns.
        const cell =
          found && found.row < 0 && gridded.kind === "lanes" && !gridded.grid.side
            ? cellAt(gridded, { x: inside.x, y: y + gridded.grid.title })
            : found;
        setSpot((old) => (sameCell(old, cell) ? old : cell));
      }}
      onPointerLeave={() => {
        setOver(null);
        setSpot(null);
      }}
    >
      <svg className="sk-figure-sheet" aria-hidden>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {drawing.items.map((item) => (
            <ItemView
              key={item.id}
              item={item}
              from={
                isArrow(item) && onShape(item.from)
                  ? shapes.get(item.from.shape)
                  : undefined
              }
              to={
                isArrow(item) && onShape(item.to)
                  ? shapes.get(item.to.shape)
                  : undefined
              }
              dark={dark}
              typing={item.id === editing ? (state.label ?? "text") : null}
              cell={item.id === editing ? state.cell : null}
              cropping={item.id === state.crop}
            />
          ))}
          {hint.ghost && (
            <g opacity={0.5}>
              <Marks marks={shapeMarks(hint.ghost, dark)} />
            </g>
          )}
        </g>
        <Around
          state={state}
          shapes={shapes}
          viewport={viewport}
          gestures={gestures}
          drag={drag}
          dragging={dragging}
          target={hint.target ?? (tool === "arrow" && !dragging ? over : null)}
          row={hint.row}
        />
        {guides.map(({ axis, at: place, from, to }, i) => {
          const [a, b] =
            axis === "x"
              ? [
                  toWindow({ x: place, y: from }, view),
                  toWindow({ x: place, y: to }, view),
                ]
              : [
                  toWindow({ x: from, y: place }, view),
                  toWindow({ x: to, y: place }, view),
                ];
          return (
            <line
              key={i}
              className="sk-figure-guide"
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
            />
          );
        })}
        {hint.moving && (
          <rect className="sk-figure-cell" {...boxToWindow(hint.moving, view)} />
        )}
        {hint.marquee && (
          <rect className="sk-figure-marquee" {...boxToWindow(hint.marquee, view)} />
        )}
      </svg>
      {hint.tip && (
        <div
          className="sk-figure-tip"
          style={{
            left: hint.tip.at.x * view.k + view.x + 16,
            top: hint.tip.at.y * view.k + view.y + 20,
          }}
        >
          {hint.tip.kind === "connect"
            ? t("Let go to connect")
            : t("Let go to add a shape")}
        </div>
      )}
      {gridded && !dragging && !state.formula && (
        <GridTools
          shape={gridded}
          over={state.cell ?? spot}
          view={view}
          gestures={gestures}
          commands={commands}
          drag={(event, started) => {
            stage.current?.focus({ preventScroll: true });
            drag(event, started);
          }}
        />
      )}
      {children}
    </div>
  );
}
/** How far outside a shape, in pixels, its rows still show their grips. */
const GRIPS = 16;

/** The place on the sheet under a press on something in its SVG. */
export const onSheetAt = (event: ReactPointerEvent, view: Viewport["view"]): Point => {
  const rect = event.currentTarget.closest("svg")!.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left - view.x) / view.k,
    y: (event.clientY - rect.top - view.y) / view.k,
  };
};
const toWindow = ({ x, y }: Point, { x: dx, y: dy, k }: Viewport["view"]): Point => ({
  x: x * k + dx,
  y: y * k + dy,
});
export const boxToWindow = (box: Box, view: Viewport["view"]): Box => ({
  ...toWindow(box, view),
  width: box.width * view.k,
  height: box.height * view.k,
});

/** The frame, handles and dots around what is selected. They are as large at every zoom. */
function Around({
  state: { drawing, selected, tool, editing: typed, formula, cell, crop, label },
  shapes,
  viewport: { view },
  gestures,
  drag,
  dragging,
  target,
  row,
}: {
  state: EditorState;
  shapes: ReadonlyMap<string, Shape>;
  viewport: Viewport;
  gestures: Gestures;
  drag: (event: ReactPointerEvent, started: Drag) => void;
  dragging: boolean;
  target: string | null;
  /** The row of the target, where an arrow goes to one. */
  row: number | undefined;
}) {
  const editing = typed ?? formula?.id ?? null;
  const aimed = target && shapes.get(target);
  const lit = aimed && (
    <path
      className="sk-figure-target"
      d={pathData(targetPath(aimed, row))}
      transform={`translate(${view.x} ${view.y}) scale(${view.k})`}
    />
  );
  const items = drawing.items.filter(({ id }) => selected.has(id));
  const [first] = items;
  if (!first) return lit;
  if (items.length === 1 && isArrow(first))
    return (
      <>
        {lit}
        <AroundArrow
          arrow={first}
          shapes={shapes}
          view={view}
          gestures={gestures}
          drag={drag}
          typing={editing === first.id}
        />
      </>
    );

  if (isPicture(first) && first.id === crop)
    return <CropFrame shape={first} view={view} gestures={gestures} drag={drag} />;

  const box = boxToWindow(boxOfItems(drawing, selected)!, view);
  const frame = {
    x: box.x - AROUND,
    y: box.y - AROUND,
    width: box.width + 2 * AROUND,
    height: box.height + 2 * AROUND,
  };
  const single = items.length === 1 && isShape(first) ? first : null;
  // Around a table you go on seeing everything while you type in its cells.
  const gridded = single && hasGrid(single) && !formula ? single : null;
  const typedRow =
    gridded?.kind === "entity" && cell && cell.row >= 0 ? cell.row : null;
  const start = (corner: Corner) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    drag(event, gestures.resize(corner, at(event)));
  };
  const at = (event: ReactPointerEvent) => onSheetAt(event, view);
  const [right, bottom] = [frame.x + frame.width, frame.y + frame.height];
  const words = single && isPicture(single) ? wordsAround(single) : [];
  return (
    <>
      {lit}
      {!single &&
        items.map((item) =>
          isShape(item) ? (
            <rect
              key={item.id}
              className="sk-figure-member"
              {...boxToWindow(item, view)}
            />
          ) : (
            <path
              key={item.id}
              className="sk-figure-member"
              d={pathData(pathOf(drawnArrow(item, shapes).pieces))}
              transform={`translate(${view.x} ${view.y}) scale(${view.k})`}
            />
          ),
        )}
      <rect className="sk-figure-frame" {...frame} />
      {gridded && tool === "select" && (
        <GridLines
          shape={gridded}
          cell={cell}
          view={view}
          onDrag={(event, axis, line) =>
            drag(event, gestures.moveLine(gridded, axis, line))
          }
        />
      )}
      {single && isPicture(single) && label !== null && (
        <AroundLabel shape={single} label={label} view={view} />
      )}
      {(editing === null || gridded) && (
        <>
          {(
            [
              [0, -1, frame.x, frame.y, right, frame.y],
              [0, 1, frame.x, bottom, right, bottom],
              [-1, 0, frame.x, frame.y, frame.x, bottom],
              [1, 0, right, frame.y, right, bottom],
            ] as const
          ).map(([dx, dy, x1, y1, x2, y2]) => (
            <line
              key={`${dx} ${dy}`}
              className="sk-figure-edge"
              data-level={dy !== 0 || undefined}
              {...{ x1, y1, x2, y2 }}
              onPointerDown={start([dx, dy])}
            />
          ))}
          {(
            [
              [-1, -1],
              [1, -1],
              [-1, 1],
              [1, 1],
            ] as const
          ).map(([dx, dy]) => (
            <rect
              key={`${dx} ${dy}`}
              className="sk-figure-handle"
              data-slant={dx === dy ? "down" : "up"}
              x={(dx < 0 ? frame.x : right) - 4.5}
              y={(dy < 0 ? frame.y : bottom) - 4.5}
              width={9}
              height={9}
              rx={2}
              onPointerDown={start([dx, dy])}
            />
          ))}
          {single &&
            tool === "select" &&
            !dragging &&
            SIDES.map((side) => {
              if (gridded && addsAt(gridded).some((one) => one === side)) return null;
              // A field that is typed in is what the arrow comes from.
              const onRow = typedRow !== null && isLevel(side) ? typedRow : null;
              const place = onSide(single, side);
              if (onRow !== null)
                place.y = middle(boxOfCell(gridded!, { row: onRow, column: 0 })).y;
              const edge = toWindow(place, view);
              const out = OUT[side];
              const x = out.x
                ? (out.x > 0 ? right : frame.x) + out.x * (DOTS - AROUND)
                : edge.x;
              const y = out.y
                ? (out.y > 0 ? bottom : frame.y) + out.y * (DOTS - AROUND)
                : edge.y;
              // It would be in the way of words beside a picture.
              const dot = { x: x - 5, y: y - 5, width: 10, height: 10 };
              if (words.some((box) => touches(dot, boxToWindow(box, view))))
                return null;
              return (
                <g
                  key={side}
                  className="sk-figure-dot"
                  data-tooltip={t("Drag to connect, click to add a shape")}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    // A message leaves a lifeline at a place on its line.
                    const from =
                      single.kind === "lifeline" && isLevel(side)
                        ? { shape: single.id, side, at: 0.5 }
                        : onRow !== null
                          ? { shape: single.id, side, row: onRow }
                          : { shape: single.id, side };
                    drag(event, gestures.connect(from, at(event), single));
                  }}
                  onDoubleClick={(event) => event.stopPropagation()}
                >
                  <circle cx={x} cy={y} r={11} />
                  <circle cx={x} cy={y} r={4.5} />
                </g>
              );
            })}
        </>
      )}
    </>
  );
}

/** The boxes of the words beside a picture and below it. */
function wordsAround(shape: PictureShape): Box[] {
  const { lines, box } = textIn(shape);
  return [...roomOfLabels(shape), ...(lines.length ? [box] : [])];
}

/** What shows which label is selected. */
function AroundLabel({
  shape,
  label,
  view,
}: {
  shape: PictureShape;
  label: number;
  view: Viewport["view"];
}) {
  const { view: shown, labels, radius } = labelsOf(shape);
  const found = labels.find(({ index }) => index === label);
  if (!found) return null;
  const { x, y } = toWindow(found.spot, view);
  const box = shown === "words" ? paperOf(found.words) : grown(found.words, 3);
  return (
    <>
      <rect className="sk-figure-label" rx={5} {...boxToWindow(box, view)} />
      {shown !== "words" && (
        <circle className="sk-figure-label" cx={x} cy={y} r={radius * view.k + 3.5} />
      )}
    </>
  );
}

function AroundArrow({
  arrow,
  shapes,
  view,
  gestures,
  drag,
  typing,
}: {
  arrow: Arrow;
  shapes: ReadonlyMap<string, Shape>;
  view: Viewport["view"];
  gestures: Gestures;
  drag: (event: ReactPointerEvent, started: Drag) => void;
  typing: boolean;
}) {
  const { pieces, corners, tracks, label } = drawnArrow(arrow, shapes);
  const first = toWindow(pieces[0]!.from, view);
  const last = toWindow(pieces.at(-1)!.to, view);
  const press = (make: () => Drag) => (event: ReactPointerEvent) => {
    if (event.button === 0) drag(event, make());
  };
  const inner =
    arrow.route === "corners"
      ? tracks.flatMap((_, i) => {
          const [a, b] = [toWindow(corners[i]!, view), toWindow(corners[i + 1]!, view)];
          // Too short to grab without hitting the corners.
          if (distance(a, b) < 24) return [];
          return [
            <Grip
              key={i}
              at={{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }}
              level={Math.abs(a.y - b.y) < Math.abs(a.x - b.x)}
              onPointerDown={press(() => gestures.moveTrack(arrow, i))}
            />,
          ];
        })
      : [
          ...pieces.flatMap((piece, i) => {
            const half = toWindow(pointAt([piece], 0.5 * lengthOf(piece)), view);
            const hidden =
              distance(toWindow(piece.from, view), toWindow(piece.to, view)) < 48;
            return hidden
              ? []
              : [
                  <circle
                    key={`add ${i}`}
                    className="sk-figure-point"
                    data-faint
                    cx={half.x}
                    cy={half.y}
                    r={4}
                    onPointerDown={press(() => gestures.bend(arrow, i, true))}
                  />,
                ];
          }),
          ...arrow.through.map((point, i) => {
            const { x, y } = toWindow(point, view);
            return (
              <circle
                key={i}
                className="sk-figure-point"
                cx={x}
                cy={y}
                r={5}
                onPointerDown={press(() => gestures.bend(arrow, i, false))}
              />
            );
          }),
        ];
  return (
    <>
      <path
        className="sk-figure-line"
        d={pathData(pathOf(pieces))}
        transform={`translate(${view.x} ${view.y}) scale(${view.k})`}
        style={{ strokeWidth: Math.max(arrow.lineWidth, 1.5 / view.k) }}
      />
      {(arrow.text.length > 0 || typing) && (
        <rect className="sk-figure-label" rx={5} {...boxToWindow(label, view)} />
      )}
      {!typing && (
        <>
          {inner}
          <circle
            className="sk-figure-point"
            cx={first.x}
            cy={first.y}
            r={5}
            onPointerDown={press(() => gestures.reconnect(arrow, "from"))}
          />
          <circle
            className="sk-figure-point"
            cx={last.x}
            cy={last.y}
            r={5}
            onPointerDown={press(() => gestures.reconnect(arrow, "to"))}
          />
        </>
      )}
    </>
  );
}

function Grip({
  at: { x, y },
  level,
  onPointerDown,
}: {
  at: Point;
  level: boolean;
  onPointerDown: (event: ReactPointerEvent) => void;
}) {
  const [width, height] = level ? [16, 7] : [7, 16];
  return (
    <rect
      className="sk-figure-grip"
      data-level={level || undefined}
      x={x - width / 2}
      y={y - height / 2}
      width={width}
      height={height}
      rx={3.5}
      onPointerDown={onPointerDown}
    />
  );
}

type Tracked = Drag | { raw: (event: PointerEvent) => void };

/** Follows a pointer from press to release, and lets two fingers move and zoom the sheet. */
function useDrag(viewport: Viewport, setDragging: (now: boolean) => void) {
  const stop = useRef<((cancel: boolean) => void) | null>(null);
  const touches = useRef(new Map<number, Point>());
  useEffect(() => () => stop.current?.(true), []);

  const track = useCallback(
    (event: ReactPointerEvent, drag: Tracked) => {
      stop.current?.(true);
      const { pointerId, clientX, clientY } = event;
      let far = false;
      let latest: PointerEvent | null = null;
      let waiting = 0;
      const apply = () => {
        waiting = 0;
        if (!latest) return;
        if ("raw" in drag) drag.raw(latest);
        else drag.move(viewport.at(latest), latest);
      };
      const move = (now: PointerEvent) => {
        if (now.pointerId !== pointerId) return;
        if (!far && Math.hypot(now.clientX - clientX, now.clientY - clientY) < FAR)
          return;
        if (!far) setDragging(true);
        far = true;
        latest = now;
        // A mouse can move more often than the screen shows.
        waiting ||= requestAnimationFrame(apply);
      };
      const up = (now: PointerEvent) => {
        if (now.pointerId !== pointerId) return;
        if (waiting) {
          cancelAnimationFrame(waiting);
          apply();
        }
        end();
        if (!("raw" in drag)) drag.done(viewport.at(now), far, now);
      };
      const lost = (now: PointerEvent) => {
        if (now.pointerId === pointerId) stop.current?.(true);
      };
      const key = (now: KeyboardEvent) => {
        if (now.key === "Escape" && far) {
          now.preventDefault();
          now.stopImmediatePropagation();
          stop.current?.(true);
        } else if (
          (now.key === "Shift" || now.key === "Control" || now.key === "Meta") &&
          latest
        ) {
          // Holding a key changes the drag at once, not at the next move.
          if (!("raw" in drag))
            drag.move(viewport.at(latest), {
              shiftKey: now.shiftKey,
              altKey: now.altKey,
              ctrlKey: now.ctrlKey,
              metaKey: now.metaKey,
            });
        }
      };
      const end = () => {
        cancelAnimationFrame(waiting);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", lost);
        window.removeEventListener("keydown", key, true);
        window.removeEventListener("keyup", key, true);
        stop.current = null;
        setDragging(false);
      };
      stop.current = (cancel) => {
        end();
        if (cancel && !("raw" in drag)) drag.cancel?.();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", lost);
      window.addEventListener("keydown", key, true);
      window.addEventListener("keyup", key, true);
    },
    [viewport, setDragging],
  );

  /** True when this press is a second finger: what the first one did stops. */
  const fingers = useCallback(
    (event: ReactPointerEvent) => {
      if (event.pointerType !== "touch") return false;
      const all = touches.current;
      all.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (all.size === 1) {
        const lift = (now: PointerEvent) => {
          all.delete(now.pointerId);
          if (all.size) return;
          window.removeEventListener("pointerup", lift);
          window.removeEventListener("pointercancel", lift);
        };
        window.addEventListener("pointerup", lift);
        window.addEventListener("pointercancel", lift);
        return false;
      }
      if (all.size > 2) return true;
      stop.current?.(true);
      const spread = () => {
        const [a, b] = [...all.values()] as [Point, Point];
        return {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          apart: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        };
      };
      const rect = event.currentTarget.getBoundingClientRect();
      let before = spread();
      const move = (now: PointerEvent) => {
        if (!all.has(now.pointerId) || all.size !== 2) return;
        all.set(now.pointerId, { x: now.clientX, y: now.clientY });
        const next = spread();
        const { x, y, k } = viewport.latest.current;
        viewport.move({ x: x + next.x - before.x, y: y + next.y - before.y, k });
        viewport.zoom((k * next.apart) / before.apart, {
          x: next.x - rect.left,
          y: next.y - rect.top,
        });
        before = next;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
      return true;
    },
    [viewport],
  );
  return { track, fingers };
}
