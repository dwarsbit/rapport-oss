import { moved } from "../editor/arrange";
import { middle } from "../geometry";
import { goesAcross, linesOf, resizedGrid } from "../grid";
import type { Drawing, Gridded } from "../model";
import { layered, type Edge, type Node } from "./layers";
import { labelOf, type Link, type Unit } from "./units";

/** The room at both ends of a lane, between two steps, and between two shapes in one step. */
const ENDS = 28;
const BETWEEN = 44;
const BESIDE = 20;
const LABEL_ROOM = 30;
/** The least height of a lane. */
const LEAST = 64;

/** Everything stays in its lane; what follows on something comes a step later than that. */
export function inLanes(
  drawing: Drawing,
  holder: Gridded,
  units: readonly Unit[],
  links: readonly Link[],
): Drawing {
  if (!links.length) return drawing;
  const level = goesAcross(holder);
  const { across: columns, down: rows } = linesOf(holder);
  const lines = level ? rows : columns;
  /** Along the lanes, and from one lane to the next. */
  const [along, over] = level ? (["x", "y"] as const) : (["y", "x"] as const);
  const [long, wide] = level
    ? (["width", "height"] as const)
    : (["height", "width"] as const);
  const laneOf = (unit: Unit) => {
    const at = middle(unit.box)[over];
    for (let i = lines.length - 2; i > 0; i--) if (at >= lines[i]!) return i;
    return 0;
  };

  const nodes = units.map((unit): Node => {
    const { [over]: now, [along]: nowAlong } = middle(unit.box);
    return { id: unit.key, before: 1, after: 1, length: 1, now, nowAlong };
  });
  /** The room before a step, for the label of an arrow that goes level to it. */
  const labels = new Map<string, number>();
  const edges = links.map(({ arrow, a, b }): Edge => {
    const label = labelOf(arrow);
    if (label && laneOf(a) === laneOf(b)) {
      // Of more arrows from one shape, only the half after they part is their own.
      const parts = links.filter((one) => one.a === a).length > 1 ? 2 : 1;
      labels.set(b.key, parts * (label[long] + LABEL_ROOM));
    }
    return { id: arrow.id, from: a.key, to: b.key };
  });
  const { places } = layered(nodes, edges);
  const all = [...new Set([...places.values()].map((place) => place.along))];
  all.sort((a, b) => a - b);
  const steps = all.map((at) =>
    units.filter((unit) => places.get(unit.key)!.along === at),
  );
  let end = 0;
  const starts = steps.map((step, i) => {
    const room = Math.max(BETWEEN, ...step.map(({ key }) => labels.get(key) ?? 0));
    const start = end + (i ? room : 0);
    const size = Math.max(...step.map(({ box }) => box[long]));
    end = start + size;
    return { start, size };
  });

  const count = level ? holder.grid.rows.length : holder.grid.columns.length;
  /** What each lane has in each step, and how much room that takes. */
  const cells = Array.from({ length: count }, (_, lane) =>
    steps.map((step) => {
      const own = step.filter((unit) => laneOf(unit) === lane);
      own.sort((a, b) => middle(a.box)[over] - middle(b.box)[over]);
      const sizes = own.map(({ box }) => box[wide]);
      const size = sizes.reduce((sum, one) => sum + one + BESIDE, -BESIDE);
      return { own, size };
    }),
  );
  const sizes = cells.map((lane) =>
    Math.max(LEAST, ...lane.map(({ size }) => size + 2 * BESIDE)),
  );
  const names = level ? holder.grid.columns[0]! : holder.grid.rows[0]!;
  const parts = [names, end + 2 * ENDS];
  const grid = resizedGrid(
    holder,
    level ? { rows: sizes, columns: parts } : { columns: sizes, rows: parts },
  );
  let next: Drawing = {
    items: drawing.items.map((item) => (item.id === holder.id ? grid : item)),
  };
  const fresh = linesOf(grid);
  const [first, top] = level
    ? [fresh.across[0]!, fresh.down]
    : [fresh.down[0]!, fresh.across];
  cells.forEach((lane, i) =>
    lane.forEach(({ own, size }, step) => {
      let at = top[i]! + (sizes[i]! - size) / 2;
      for (const { ids, box } of own) {
        const { start, size: room } = starts[step]!;
        const place = first + names + ENDS + start + (room - box[long]) / 2;
        const [by, off] = [place - box[along], at - box[over]];
        next = moved(next, ids, level ? { x: by, y: off } : { x: off, y: by });
        at += box[wide] + BESIDE;
      }
    }),
  );
  return next;
}
