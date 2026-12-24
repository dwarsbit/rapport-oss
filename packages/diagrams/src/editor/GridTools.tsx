import { t } from "@scholarkit/i18n";
import { showMenu } from "@scholarkit/menu";
import { GripVertical, Plus } from "lucide-react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { boxOfCell, firstOf, linesOf, mayChange, type Axis, type Cell } from "../grid";
import type { Box, Gridded } from "../model";
import type { Commands } from "./commands";
import type { Drag, Gestures } from "./gestures";
import { gridMenu } from "./menu";
import type { View } from "./viewport";

const AXES: readonly Axis[] = ["row", "column"];
const toWindow = ({ x, y, width, height }: Box, view: View): Box => ({
  x: x * view.k + view.x,
  y: y * view.k + view.y,
  width: width * view.k,
  height: height * view.k,
});

/** On the sheet: the lines between rows and columns to drag, and the cell that is typed in. */
export function GridLines({
  shape,
  cell,
  view,
  onDrag,
}: {
  shape: Gridded;
  cell: Cell | null;
  view: View;
  onDrag: (event: ReactPointerEvent, axis: Axis, line: number) => void;
}) {
  const { across, down } = linesOf(shape);
  const box = toWindow(shape, view);
  const top = down[0]! * view.k + view.y;
  return (
    <>
      {AXES.flatMap((axis) => {
        const places = axis === "row" ? down : across;
        return places.slice(1, -1).map((place, i) => {
          const at = place * view.k + (axis === "row" ? view.y : view.x);
          // A hidden row has no line of its own.
          if (places[i] === place || places[i + 2] === place) return null;
          return (
            <line
              key={`${axis} ${i}`}
              className="sk-figure-edge"
              data-level={axis === "row" || undefined}
              {...(axis === "row"
                ? { x1: box.x, x2: box.x + box.width, y1: at, y2: at }
                : { x1: at, x2: at, y1: top, y2: box.y + box.height })}
              onPointerDown={(event) => {
                if (event.button === 0) onDrag(event, axis, i + 1);
              }}
            />
          );
        });
      })}
      {cell && (
        <rect className="sk-figure-cell" {...toWindow(boxOfCell(shape, cell), view)} />
      )}
    </>
  );
}

const addName = ({ kind }: Gridded, axis: Axis) =>
  kind === "lanes"
    ? t("Add a lane")
    : axis === "row"
      ? t("Add a row")
      : t("Add a column");
const gripName = ({ kind }: Gridded, axis: Axis) =>
  kind === "lanes"
    ? t("Move this lane")
    : axis === "row"
      ? t("Move this row")
      : t("Move this column");

/** The sides with a button that adds a row or a column, where others have a dot for an arrow. */
export const addsAt = (shape: Gridded): readonly ("right" | "bottom")[] =>
  shape.kind === "table"
    ? ["right", "bottom"]
    : shape.kind === "entity"
      ? ["bottom"]
      : [];

/** Over the sheet: the buttons that add a row or column, and the grips that move one. */
export function GridTools({
  shape,
  over,
  view,
  gestures,
  commands,
  drag,
}: {
  shape: Gridded;
  /** The cell under the pointer, or the one that is typed in. */
  over: Cell | null;
  view: View;
  gestures: Gestures;
  commands: Commands;
  drag: (event: ReactPointerEvent, started: Drag) => void;
}) {
  const box = toWindow(shape, view);
  const quiet = (event: ReactPointerEvent) => event.stopPropagation();
  return (
    <>
      {addsAt(shape).map((side) => {
        const axis = side === "right" ? "column" : "row";
        const place =
          side === "right"
            ? { left: box.x + box.width + OUTSIDE, top: box.y + box.height / 2 }
            : { left: box.x + box.width / 2, top: box.y + box.height + OUTSIDE };
        return (
          <button
            key={side}
            type="button"
            className="sk-figure-add"
            aria-label={addName(shape, axis)}
            title={addName(shape, axis)}
            style={place}
            onPointerDown={quiet}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={() => commands.grow(shape.id, axis)}
          >
            <Plus aria-hidden />
          </button>
        );
      })}
      {over &&
        over.row >= 0 &&
        AXES.filter((axis) => mayChange(shape, axis)).map((axis) => {
          const index = axis === "row" ? over.row : over.column;
          if (index < firstOf(shape, axis)) return null;
          const own = toWindow(boxOfCell(shape, over), view);
          const across = axis === "row";
          return (
            <button
              key={axis}
              type="button"
              className="sk-figure-move"
              data-level={!across || undefined}
              aria-label={gripName(shape, axis)}
              title={gripName(shape, axis)}
              style={
                across
                  ? { left: box.x, top: own.y + own.height / 2 }
                  : { left: own.x + own.width / 2, top: box.y }
              }
              onDoubleClick={(event) => event.stopPropagation()}
              // The sheet has the keyboard: this button goes away while its row moves.
              onMouseDown={(event) => event.preventDefault()}
              onPointerDown={(event) => {
                if (event.button !== 0) return quiet(event);
                const { left, bottom } = event.currentTarget.getBoundingClientRect();
                const menu = () =>
                  showMenu({
                    x: left,
                    y: bottom + 4,
                    entries: gridMenu(shape, axis, index, commands),
                  });
                drag(event, gestures.reorder(shape, axis, index, menu));
              }}
            >
              <GripVertical aria-hidden />
            </button>
          );
        })}
    </>
  );
}
/** From a shape to the middle of a button beside it. */
const OUTSIDE = 25;
