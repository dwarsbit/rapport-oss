import {
  fromJson,
  newArrow,
  newId,
  isMute,
  newShape,
  onShape,
  toJson,
  turns,
  type Align,
  type Arrow,
  type Box,
  type Drawing,
  type End,
  type Item,
  type OnShape,
  type Point,
  type Run,
  type Shape,
  type Side,
  type Turn,
} from "../model";
import { boxAround, grown, isLevel, middle } from "../geometry";
import { lengthOfAll, pointAt, routed } from "../route";
import { figureOver, onSide } from "../shapes";
import { layOut, sizeOf } from "../text";
import { boundsOf } from "../scene";
import { number, readCells, type Cell, type Style } from "./cells";
import { gridFor, type FoundGrid } from "./grids";
import { readLabel } from "./label";
import {
  fontOf,
  hasEffect,
  headOf,
  inkColor,
  isEven,
  isLane,
  isLight,
  isPicture,
  isUnseen,
  kindName,
  kindOf,
  lineStyleOf,
  losesInk,
  paintFor,
  readColor,
  turnsOf,
  uprightOf,
} from "./look";
import { readClip, type Asked } from "./pictures";

/** What we draw in another way than the file asks for, or not at all. */
export const DIFFERENCES = [
  /** A picture or icon that isn't in the file: a dashed box keeps its place. */
  "picture",
  /** A shape we don't have: a rectangle. */
  "shape",
  /** It was turned or mirrored: it stands upright. */
  "turned",
  /** The closest arrowhead we have. */
  "arrowhead",
  /** A color or a size inside a text: the words are the same. */
  "text",
  /** A shadow, a gradient, a color you can see through. */
  "effect",
  /** A label that is now a text beside its arrow. */
  "label",
  "link",
  /** Hidden items are left out. */
  "hidden",
  /** An arrow without a place to start or end is left out. */
  "loose",
] as const;

export interface Difference {
  what: (typeof DIFFERENCES)[number];
  count: number;
  /** The items it is about; none for what is left out. */
  items: string[];
}

export interface Page {
  name: string;
  drawing: Drawing;
  differences: Difference[];
  /** The pictures whose pixels aren't read yet, by the dashed box that keeps their place. */
  pictures: ReadonlyMap<string, Asked>;
}

/** More groups in each other than anyone makes: only a damaged file has them. */
const MOST_GROUPS = 20;

/** A cell with what the ones around it give it. */
interface Placed {
  cell: Cell;
  /** The corner its places count from. */
  from: Point;
  /** What it is in, when that isn't a layer. */
  holder: Cell | null;
  groups: string[];
}

export function readPage(name: string, model: Element): Page {
  const cells = readCells(model);
  const inside = new Map<string, Cell[]>();
  for (const cell of cells) {
    const parent = cell.parent ?? "";
    const beside = inside.get(parent);
    if (beside) beside.push(cell);
    else inside.set(parent, [cell]);
  }

  const found = new Map<Difference["what"], { count: number; items: Set<string> }>();
  const differs = (what: Difference["what"], item?: Item) => {
    const one = found.get(what) ?? { count: 0, items: new Set<string>() };
    if (item && one.items.has(item.id)) return;
    one.count++;
    if (item) one.items.add(item.id);
    found.set(what, one);
  };

  const pictures = new Map<string, Asked>();

  /* ---------- Shapes ---------- */

  /** The shape an arrow to a cell ends on, and the box of a cell that isn't drawn. */
  const shapes = new Map<string, Shape>();
  const byOurId = new Map<string, Shape>();
  const boxes = new Map<string, Box>();
  /** Cells that are one shape of ours with what is in them. */
  const grids = new Map<Cell, FoundGrid>();
  /** What is a part of such a shape, with its row there. */
  const parts = new Map<string, { of: Cell; row: number | null }>();

  const boxOf = ({ cell, from, holder }: Placed): Box | null => {
    const { geometry, style } = cell;
    if (!geometry) return null;
    const { width, height, offset } = geometry;
    const [across, down] =
      geometry.relative && holder?.geometry
        ? [holder.geometry.width, holder.geometry.height]
        : [1, 1];
    const [x, y] = geometry.relative
      ? [geometry.x * across + offset.x, geometry.y * down + offset.y]
      : [geometry.x, geometry.y];
    const box = { x: from.x + x, y: from.y + y, width, height };
    if (Math.abs(number(style.get("rotation")) % 180) !== 90) return box;
    // Turned a quarter around its middle.
    const { x: cx, y: cy } = middle(box);
    return { x: cx - height / 2, y: cy - width / 2, width: height, height: width };
  };

  const lookOf = ({ cell: { style }, groups }: Placed) => ({
    font: fontOf(style),
    size: number(style.get("fontSize"), 12),
    lineStyle: lineStyleOf(style),
    groups,
  });
  const alignOf = (style: Style, usual: Align = "center"): Align => {
    const align = style.get("align");
    return align === "left" || align === "right" || align === "center" ? align : usual;
  };

  /** A text in a box: at its top, in its middle or at its bottom. */
  function textIn(
    box: Box,
    runs: Run[],
    placed: Placed,
    more: Partial<Shape> = {},
  ): Shape {
    const { style } = placed.cell;
    const { font, size, groups } = lookOf(placed);
    const { height } = sizeOf(layOut(runs, font, size, box.width));
    const at = uprightOf(style);
    const free = box.height - height;
    const y = box.y + (at === "top" ? 0 : at === "bottom" ? free : free / 2);
    return newShape(
      "text",
      { ...box, y, height },
      {
        text: runs,
        font,
        size,
        groups,
        align: alignOf(style),
        color: inkColor(style.get("fontColor")),
        wraps: true,
        ...more,
      },
    );
  }

  /** The items of a cell. The first one is what arrows to it end on. */
  function shapesFor(placed: Placed): Item[] {
    const { cell } = placed;
    const { style } = cell;
    const box = boxOf(placed);
    if (!box) return [];
    boxes.set(cell.id, box);
    const grid = grids.get(cell);
    if (grid) return gridItems(placed, grid);
    const { runs, plainer, link } = readLabel(cell.value, style, isLane(style));
    const items = itemsFor(box, runs, placed);
    const [first] = items;
    if (!first) return [];
    if (plainer) differs("text", items.at(-1));
    if (hasEffect(style)) differs("effect", first);
    if (cell.link || link) differs("link", first);
    if (first.kind !== "arrow" && !shapes.has(cell.id)) {
      shapes.set(cell.id, first);
      byOurId.set(first.id, first);
    }
    return items;
  }

  function gridItems({ cell }: Placed, grid: FoundGrid): Item[] {
    const { shape, title, plainer, link, turned } = grid;
    if (plainer || losesInk(cell.style, shape.color)) differs("text", shape);
    if (link) differs("link", shape);
    if (turned) differs("turned", shape);
    if (hasEffect(cell.style)) differs("effect", shape);
    shapes.set(cell.id, shape);
    byOurId.set(shape.id, shape);
    return title ? together([title, shape]) : [shape];
  }

  function itemsFor(box: Box, runs: Run[], placed: Placed): Item[] {
    const { style } = placed.cell;
    if (kindName(style) === "line") return [lineFor(box, placed)];
    if (isPicture(style)) return pictureFor(box, runs, placed);
    const kind = kindOf(style);
    // Without a look of its own, it is only its text, or holds a group together.
    if (!style.has("image") && (kind === "text" || (kind && isUnseen(style)))) {
      if (!runs.length) return [];
      const text = textIn({ ...box, width: Math.max(1, box.width) }, runs, placed, {
        align: alignOf(style, kind === "text" ? "left" : "center"),
        wraps: style.get("whiteSpace") === "wrap",
      });
      return [text];
    }
    if (box.width <= 0 || box.height <= 0) return [];
    if (isLane(style)) {
      const lane = laneFor(box, runs, placed);
      if (!style.has("image")) return lane;
      // Theirs is in the corner of the title.
      const icon = { ...box, x: box.x + box.width - 16, width: 16, height: 16 };
      return [...lane, placeFor(icon, placed, true)];
    }

    const look = lookOf(placed);
    const paint = paintFor(style);
    // Ours has no text for a start: then it is a circle.
    const ours = kind && runs.length && isMute({ kind }) ? "ellipse" : kind;
    const way = turnsOf(style, ours ?? "rectangle");
    const turned = way ?? { shape: 0, text: 0 };
    const may = turns({ kind: ours ?? "rectangle" });
    // A start is all in the color of its line: theirs is in that of its fill.
    const fill =
      ours && isMute({ kind: ours }) ? readColor(style.get("fillColor")) : null;
    const color = fill ? inkColor(fill) : paint.color;
    const shape = withTurn(
      newShape(ours ?? "rectangle", box, {
        ...look,
        color,
        lineWidth: paint.lineWidth,
      }),
      may ? turned.shape : 0,
    );
    if (!kind) differs("shape", shape);
    const lies = runs.length > 0 && (turned.text === 180 || (!may && turned.text));
    if (!way || lies || (!may && turned.shape)) differs("turned", shape);
    const items = withText(shape, box, runs, placed, turned);
    // A box with a small picture beside its text.
    return style.has("image")
      ? together([...items, placeFor(iconBox(box, style), placed, true)])
      : items;
  }

  /** A shape with its text: in it, or as an item of its own where ours can't have it. */
  function withText(
    shape: Shape,
    box: Box,
    runs: Run[],
    placed: Placed,
    turned: { shape: number; text: number },
  ): Item[] {
    const { style } = placed.cell;
    if (!runs.length) return [shape];

    const around = textAround(box, runs, placed);
    if (
      around &&
      shape.kind === "actor" &&
      style.get("verticalLabelPosition") !== "top"
    )
      return [{ ...shape, ...figureOver(box), text: runs }];
    if (around) return together([shape, around]);
    if (shape.kind === "lifeline") return [{ ...shape, text: runs }];
    const may = turns(shape);
    const at = uprightOf(style);
    const inner = grown(box, -Math.min(8, box.width / 4, box.height / 4));
    // Text turns with a shape of ours. When theirs doesn't, it is a text of its own.
    const aside = may && turned.text !== 180 ? turned.text : 0;
    if (aside && at === "middle" && (isEven(shape.kind) || aside === turned.shape))
      return [{ ...withTurn(shape, aside), text: runs, align: alignOf(style) }];
    const text = textIn(inner, runs, placed);
    if (aside) differs("turned", text);
    const stays = may && turned.shape % 180 !== 0;
    // Ours have their text in the middle, but for a few: it gets a text of its own.
    const beyond = at !== "middle" && inner.height - text.height > shape.size;
    if (stays || (beyond && shape.kind !== "package")) {
      if (at === "top" && shape.kind === "rectangle" && !losesInk(style, shape.color))
        return [{ ...shape, kind: "frame", text: runs, align: alignOf(style) }];
      if (typeof shape.color === "string" || !shape.color.fill)
        return together([shape, text]);
      // The color under it is the same on a dark sheet, so its own is too.
      const line = readColor(style.get("fontColor")) ?? "#000000";
      return together([shape, { ...text, color: { fill: null, line } }]);
    }
    if (losesInk(style, shape.color)) differs("text", shape);
    return [{ ...shape, text: runs, align: alignOf(style) }];
  }

  /** A dashed box where a picture comes. */
  function placeFor(box: Box, placed: Placed, fills: boolean): Shape {
    const { style } = placed.cell;
    const shape = newShape("rectangle", box, {
      color: "gray",
      lineWidth: 1,
      lineStyle: "dashed",
      groups: placed.groups,
    });
    const line = readColor(style.get("imageBorder"));
    pictures.set(shape.id, {
      src: style.get("image") ?? "",
      ...readClip(style),
      fills,
      border: line ? { line, lineWidth: number(style.get("strokeWidth"), 1) } : null,
    });
    differs("picture", shape);
    return shape;
  }

  function pictureFor(box: Box, runs: Run[], placed: Placed): Item[] {
    const { style } = placed.cell;
    const turned =
      number(style.get("rotation")) % 360 !== 0 ||
      ["flipH", "flipV", "imageFlipH", "imageFlipV"].some(
        (name) => style.get(name) === "1",
      );
    const shape = placeFor(box, placed, !turned && style.get("imageAspect") === "0");
    if (turned) differs("turned", shape);
    if (readColor(style.get("imageBackground"))) differs("effect", shape);
    if (!runs.length) return [shape];
    return together([
      shape,
      textAround(box, runs, placed) ?? textIn(box, runs, placed),
    ]);
  }

  const together = (items: Item[]): Item[] => {
    const group = newId();
    return items.map((item) => ({ ...item, groups: [group, ...item.groups] }));
  };

  const lineFor = (box: Box, placed: Placed): Arrow => {
    const { style } = placed.cell;
    const { x, y } = middle(box);
    const upright = /north|south/.test(style.get("direction") ?? "");
    const [start, stop] = upright
      ? [
          { x, y: box.y },
          { x, y: box.y + box.height },
        ]
      : [
          { x: box.x, y },
          { x: box.x + box.width, y },
        ];
    return newArrow(start, stop, {
      route: "straight",
      endHead: "none",
      lineWidth: number(style.get("strokeWidth"), 1),
      lineStyle: lineStyleOf(style),
      color: inkColor(style.get("strokeColor")),
      groups: placed.groups,
    });
  };

  /** A box with a title along its top or its left side: we draw it as two boxes. */
  function laneFor(box: Box, runs: Run[], placed: Placed): Item[] {
    const { style } = placed.cell;
    const look = lookOf(placed);
    const { color, lineWidth } = paintFor(style);
    const body = newShape("rectangle", box, {
      ...look,
      lineWidth,
      color: {
        fill: readColor(style.get("swimlaneFillColor")) ?? null,
        line: typeof color === "string" ? "#000000" : color.line,
      },
    });
    const across = style.get("horizontal") !== "0";
    const size = Math.min(
      number(style.get("startSize"), kindName(style) === "table" ? 0 : 23),
      across ? box.height : box.width,
    );
    if (size <= 0) return [body];
    const title = newShape(
      "rectangle",
      across ? { ...box, height: size } : { ...box, width: size },
      { ...look, color, lineWidth, align: alignOf(style) },
    );
    if (across || !runs.length) {
      if (runs.length && losesInk(style, color)) differs("text", title);
      return [body, { ...title, text: runs }];
    }
    // A title that stood on its side goes to the top of the box.
    const room = { x: box.x + size + 8, y: box.y + 6, width: 80, height: 18 };
    const text = textIn(room, runs, placed, { align: "left", wraps: false });
    differs("turned", text);
    return [body, title, { ...text, y: room.y }];
  }

  /** The text of a label outside its shape; null when it is inside. */
  function textAround(box: Box, runs: Run[], placed: Placed): Shape | null {
    const { style } = placed.cell;
    const beside = labelBeside(box, style);
    if (!beside) return null;
    const text = textIn(beside, runs, placed, { wraps: false });
    return style.get("verticalLabelPosition") === "top"
      ? { ...text, y: box.y - text.height }
      : text;
  }

  /** The box of a label outside its shape; null when it is inside. */
  function labelBeside(box: Box, style: Style): Box | null {
    const upright = style.get("verticalLabelPosition") ?? "middle";
    const level = style.get("labelPosition") ?? "center";
    if (upright === "bottom") return { ...box, y: box.y + box.height + 2, height: 0 };
    if (upright === "top") return { ...box, height: 0 };
    if (level === "right") return { ...box, x: box.x + box.width + 4 };
    if (level === "left") return { ...box, x: box.x - box.width - 4 };
    return null;
  }

  /* ---------- Arrows ---------- */

  function endOf(
    id: string | null,
    x: string | undefined,
    y: string | undefined,
    free: Point | null,
    level?: number,
  ): End | null {
    const [across, down] = [number(x, 0.5), number(y, 0.5)];
    const part = id === null ? undefined : parts.get(id);
    const whole = part && shapes.get(part.of.id);
    if (whole) {
      const { row } = part;
      if (row !== null)
        return {
          shape: whole.id,
          row,
          ...(x === undefined ? {} : { side: across < 0.5 ? "left" : "right" }),
        };
      const own = boxes.get(id!);
      if (x === undefined || y === undefined || !own) return { shape: whole.id };
      return sideAt(
        whole.id,
        (own.x + across * own.width - whole.x) / whole.width,
        (own.y + down * own.height - whole.y) / whole.height,
      );
    }
    const shape = id === null ? undefined : shapes.get(id);
    // A message goes from line to line at the height it is led through.
    if (shape?.kind === "lifeline" && level !== undefined) {
      const at = (level - shape.y) / shape.height;
      if (at > 0 && at <= 1) return { shape: shape.id, side: "right", at };
    }
    if (shape)
      return x === undefined || y === undefined
        ? { shape: shape.id }
        : sideAt(shape.id, across, down);
    // To a shape that has no look, it ends where that is.
    const box = id === null ? undefined : boxes.get(id);
    if (box) return { x: box.x + across * box.width, y: box.y + down * box.height };
    return free;
  }

  function arrowFor(placed: Placed): Item[] {
    const { cell, from } = placed;
    const { style, geometry } = cell;
    if (style.get("strokeColor") === "none") return [];
    const moved = (point: Point): Point => ({
      x: point.x + from.x,
      y: point.y + from.y,
    });
    const [start, stop] = [geometry?.start, geometry?.stop];
    const through = (geometry?.points ?? []).map(moved);
    /** How high a message is, when its end doesn't say so. */
    const levelOf = (y: string | undefined, by: Point | undefined) =>
      y === undefined ? by?.y : undefined;
    const a = endOf(
      cell.source,
      style.get("exitX"),
      style.get("exitY"),
      start ? moved(start) : null,
      levelOf(style.get("exitY"), through[0]),
    );
    const b = endOf(
      cell.target,
      style.get("entryX"),
      style.get("entryY"),
      stop ? moved(stop) : null,
      levelOf(style.get("entryY"), through.at(-1)),
    );
    if (!a || !b) {
      differs("loose");
      return [];
    }
    const route =
      style.get("curved") === "1"
        ? "curved"
        : (style.get("edgeStyle") ?? "none") === "none"
          ? "straight"
          : "corners";
    const [startHead, endHead] = [headOf(style, "start"), headOf(style, "end")];
    let arrow = newArrow(a, b, {
      route,
      startHead: startHead.head,
      endHead: endHead.head,
      color: inkColor(style.get("strokeColor")),
      lineWidth: number(style.get("strokeWidth"), 1),
      lineStyle: lineStyleOf(style),
      through: route === "corners" ? [] : through,
      groups: placed.groups,
    });
    if (route === "corners") arrow = { ...arrow, tracks: tracksOf(arrow, through) };
    if (!startHead.same || !endHead.same) differs("arrowhead", arrow);
    if (hasEffect(style)) differs("effect", arrow);
    if (cell.link) differs("link", arrow);

    // Its labels: its own text, and cells in it. We have one, the others become texts beside it.
    const { pieces } = routed(arrow, byOurId);
    const texts: Shape[] = [];
    const labels = (inside.get(cell.id) ?? []).filter(
      (one) => one !== cell && one.visible,
    );
    for (const label of [cell, ...labels]) {
      const { runs, plainer, link } = readLabel(label.value, label.style);
      if (!runs.length) continue;
      const at = Math.min(1, Math.max(0, ((label.geometry?.x ?? 0) + 1) / 2));
      const look = {
        font: fontOf(label.style),
        size: number(label.style.get("fontSize"), 11),
      };
      let item: Item;
      if (!arrow.text.length && !isLight(label.style)) {
        item = arrow = { ...arrow, ...look, text: runs, labelAt: at };
        if (losesInk(label.style, "white")) differs("text", arrow);
      } else {
        const { width, height } = sizeOf(layOut(runs, look.font, look.size));
        const { x, y } = pointAt(pieces, lengthOfAll(pieces) * at);
        const box = { x: x - width / 2, y: y - height - 3, width, height };
        item = newShape("text", box, {
          ...look,
          text: runs,
          align: "center",
          color: inkColor(label.style.get("fontColor")),
          groups: placed.groups,
        });
        texts.push(item);
        differs("label", item);
      }
      if (plainer) differs("text", item);
      if (link || (label !== cell && label.link)) differs("link", item);
    }
    return [arrow, ...texts];
  }

  /** Where a line with corners turns, from the points it is led through. */
  function tracksOf(arrow: Arrow, through: readonly Point[]): number[] {
    if (!through.length) return [];
    const [sideA, sideB] = routed(arrow, byOurId).sides;
    if (!sideA || !sideB) return [];
    const { from } = arrow;
    let at: Point = onShape(from)
      ? onSide(byOurId.get(from.shape)!, sideA, from.at)
      : from;
    let axis: "x" | "y" = isLevel(sideA) ? "x" : "y";
    const tracks: number[] = [];
    for (const point of through) {
      // To a point beside the way it goes, it turns twice.
      const other = axis === "x" ? "y" : "x";
      const [along, beside] = [
        Math.abs(point[axis] - at[axis]) >= 1,
        Math.abs(point[other] - at[other]) >= 1,
      ];
      // It turns where it starts: our own way is better.
      if (!along && beside) return [];
      if (along) {
        tracks.push(point[axis]);
        axis = other;
        if (beside) {
          tracks.push(point[other]);
          axis = other === "x" ? "y" : "x";
        }
      }
      at = point;
    }
    // The last parts lead to the end by themselves.
    const odd = isLevel(sideA) === isLevel(sideB) ? 1 : 0;
    if (tracks.length % 2 !== odd) tracks.pop();
    return tracks;
  }

  /* ---------- All of them, in the order they are drawn ---------- */

  /** The table, lanes or class a cell is with what is in it, when ours can be the same. */
  function gridOf(placed: Placed): FoundGrid | null {
    const box = boxOf(placed);
    if (!box || box.width <= 0 || box.height <= 0) return null;
    const holds = ({ id }: Cell) =>
      (inside.get(id) ?? []).filter((one) => one.is === "shape" && one.id !== id);
    const all = [placed.cell, ...holds(placed.cell)];
    if (all.some((one) => holds(one).some(({ visible }) => !visible))) return null;
    return gridFor(placed.cell, box, lookOf(placed), holds);
  }

  const placed: Placed[] = [];
  const seen = new Set<Cell>();
  const visit = (
    cell: Cell,
    from: Point,
    holder: Cell | null,
    groups: string[],
    shown: boolean,
  ) => {
    // A damaged file can have a cell in itself.
    if (seen.has(cell)) return;
    seen.add(cell);
    const drawn = shown && cell.visible;
    const open = drawn && !cell.collapsed;
    const own = (inside.get(cell.id) ?? []).filter((one) => one !== cell);
    const isShape = cell.is === "shape";
    const part = parts.has(cell.id);
    const grid =
      isShape && open && !part ? gridOf({ cell, from, holder, groups }) : null;
    if (grid) grids.set(cell, grid);
    // What is drawn in lanes moves along with them, without a group.
    else if (isShape && open && own.length && !part && groups.length < MOST_GROUPS)
      groups = [newId(), ...groups];
    for (const [one, row] of grid?.parts ?? []) parts.set(one.id, { of: cell, row });
    if (part) {
      const box = boxOf({ cell, from, holder, groups });
      if (box) boxes.set(cell.id, box);
    } else if (cell.is !== "layer") {
      if (drawn) placed.push({ cell, from, holder, groups });
      else differs("hidden");
    }
    // What is in an arrow are its labels.
    if (cell.is === "arrow") return;
    const { geometry } = cell;
    const corner =
      isShape && geometry && !geometry.relative
        ? { x: from.x + geometry.x, y: from.y + geometry.y }
        : from;
    // The last one goes on the pile first: the one on top is next.
    for (const one of own.toReversed())
      pile.push(() => visit(one, corner, isShape ? cell : null, groups, open));
  };
  // A pile, not calls in calls: a file can have cells in cells without end.
  const pile = (inside.get("") ?? [])
    .toReversed()
    .map((cell) => () => visit(cell, { x: 0, y: 0 }, null, [], true));
  for (let next = pile.pop(); next; next = pile.pop()) next();

  // Shapes first: arrows look for theirs.
  const items = new Map<Placed, Item[]>();
  for (const one of placed) if (one.cell.is === "shape") items.set(one, shapesFor(one));
  for (const one of placed) if (one.cell.is === "arrow") items.set(one, arrowFor(one));
  const all = placed.flatMap((one) => items.get(one) ?? []);

  // A colored sheet is a box behind it all: ours has no color.
  const sheet = readColor(model.getAttribute("background") ?? undefined);
  const room =
    sheet &&
    sheet !== "#ffffff" &&
    boxAround(all.map((item) => boundsOf(item, byOurId)));
  if (room)
    all.unshift(
      newShape("rectangle", grown(room, 20), {
        color: { fill: sheet, line: sheet },
        lineWidth: 0,
      }),
    );

  // As a file is read: everything within its limits.
  const drawing = fromJson(toJson({ items: all }))!;
  const kept = new Set(drawing.items.map(({ id }) => id));
  return {
    name,
    drawing,
    pictures: new Map([...pictures].filter(([id]) => kept.has(id))),
    differences: DIFFERENCES.flatMap((what) => {
      const one = found.get(what);
      if (!one) return [];
      return [
        { what, count: one.count, items: [...one.items].filter((id) => kept.has(id)) },
      ];
    }),
  };
}

const withTurn = (shape: Shape, turn: number): Shape =>
  turn ? { ...shape, turn: turn as Turn } : shape;

/** The small picture in a box with a text: at the left and half way down, unless it says so. */
function iconBox(box: Box, style: Style): Box {
  const width = number(style.get("imageWidth"), 24);
  const height = number(style.get("imageHeight"), 24);
  const space = number(style.get("spacing"), 2) + 5;
  const [free, below] = [box.width - width, box.height - height];
  const level = { center: free / 2, right: free - space }[
    style.get("imageAlign") ?? ""
  ];
  const upright = { top: space, bottom: below - space }[
    style.get("imageVerticalAlign") ?? ""
  ];
  return {
    x: box.x + (level ?? space),
    y: box.y + (upright ?? below / 2),
    width,
    height,
  };
}

/** An end at a place in a shape (0 to 1 both ways): on the side it is nearest to. */
function sideAt(shape: string, x: number, y: number): OnShape {
  const sides: { side: Side; away: number; at: number }[] = [
    { side: "top", away: y, at: x },
    { side: "bottom", away: 1 - y, at: x },
    { side: "left", away: x, at: y },
    { side: "right", away: 1 - x, at: y },
  ];
  const { side, away, at } = sides.reduce((best, one) =>
    one.away < best.away ? one : best,
  );
  // In the middle, it goes to the side that faces the other end.
  return away > 0.4 ? { shape } : { shape, side, at: Math.min(1, Math.max(0, at)) };
}
