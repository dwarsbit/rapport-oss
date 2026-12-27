import { holdsBox, middle } from "../geometry";
import { cellsOf, linesOf, goesAcross, textAt } from "../grid";
import {
  hasGrid,
  holdsItems,
  isArrow,
  isPicture,
  isShape,
  onShape,
  textOf,
  textsOf,
  type Arrow,
  type Drawing,
  type End,
  type Gridded,
  type Item,
  type Shape,
} from "../model";
import { LOOKS, ROLES, type Role } from "./draft";

/** At most this much of a sheet goes to the model, in characters. */
const ROOM = 9000;
const MOST_WORDS = 240;

/**
 * Short names for what is on the sheet, for a model to point at. They stay the same as long as the
 * conversation goes on, also for what was drawn, moved or changed in between.
 */
export class SheetNames {
  private readonly names = new Map<string, string>();
  private readonly ids = new Map<string, string>();
  private last = { s: 0, r: 0 };

  /** The name of an item, new if it has none yet. */
  of(id: string, kind: "s" | "r"): string {
    const known = this.names.get(id);
    if (known) return known;
    let name;
    do name = `${kind}${++this.last[kind]}`;
    while (this.ids.has(name));
    return this.give(id, name);
  }
  /** Gives it the name the model chose for it, if that isn't taken. */
  give(id: string, name: string): string {
    if (this.ids.has(name) || this.names.has(id)) return this.of(id, "s");
    this.names.set(id, name);
    this.ids.set(name, id);
    return name;
  }
  /** An item that is gone for good: its name can be used again. */
  forget(id: string) {
    const name = this.names.get(id);
    this.names.delete(id);
    if (name) this.ids.delete(name);
  }
  has = (name: string): boolean => this.ids.has(name);
  /** The item on this sheet with a name. An arrow is also known by its ends, as "s1>s2". */
  find(drawing: Drawing, name: string): Item | undefined {
    const id = this.ids.get(name);
    const own = drawing.items.find((item) => item.id === id);
    if (own) return own;
    const [from, to] = name.split(/\s*(?:->|>)\s*/).map((end) => this.ids.get(end));
    return from && to ? arrowBetween(drawing, from, to) : undefined;
  }
  clear() {
    this.names.clear();
    this.ids.clear();
    this.last = { s: 0, r: 0 };
  }
}

export const arrowBetween = (
  drawing: Drawing,
  from: string,
  to: string,
): Arrow | undefined =>
  drawing.items
    .filter(isArrow)
    .find(
      (arrow) =>
        onShape(arrow.from) &&
        onShape(arrow.to) &&
        arrow.from.shape === from &&
        arrow.to.shape === to,
    );

/** What a shape is in a draft, by how it looks. */
export const roleIn = ({ kind, color }: Shape): Role | undefined =>
  ROLES.find((role) => LOOKS[role].kind === kind && LOOKS[role].color === color) ??
  ROLES.find((role) => LOOKS[role].kind === kind);

/** The names of the lanes, from the first to the last. */
export const lanesOf = (lanes: Gridded): string[] =>
  goesAcross(lanes)
    ? lanes.grid.rows.map((_, row) => textOf(textAt(lanes, { row, column: 0 })))
    : lanes.grid.columns.map((_, column) => textOf(textAt(lanes, { row: 0, column })));

/** Where a shape is: the smallest frame or lanes around it, and the name of its part. */
export function partOf(
  drawing: Drawing,
  shape: Shape,
): { holder: Shape; name: string } | undefined {
  const holders = drawing.items
    .filter(isShape)
    .filter((one) => one !== shape && holdsItems(one) && holdsBox(one, shape));
  holders.sort((a, b) => a.width * a.height - b.width * b.height);
  const [holder] = holders;
  if (!holder) return undefined;
  if (!hasGrid(holder)) return { holder, name: textOf(holder.text) };
  const { across, down } = linesOf(holder);
  const { x, y } = middle(shape);
  const [lines, at] = goesAcross(holder) ? [down, y] : [across, x];
  const lane = Math.max(
    0,
    lines.slice(0, -1).findLastIndex((line) => at >= line),
  );
  return { holder, name: lanesOf(holder)[lane] ?? "" };
}

const quote = (text: string) => {
  const flat = text
    .replaceAll("\u00a0", " ")
    .replaceAll('"', "'")
    .replaceAll("\n", " / ");
  return `"${flat.length > MOST_WORDS ? `${flat.slice(0, MOST_WORDS)}…` : flat}"`;
};
function kindOf(shape: Shape): string {
  if (shape.kind === "start" || shape.kind === "end") return `${shape.kind} dot`;
  return roleIn(shape) ?? shape.kind;
}
function saying(shape: Shape): string {
  if (shape.kind === "lanes" && hasGrid(shape))
    return lanesOf(shape).map(quote).join(", ");
  if (hasGrid(shape))
    return cellsOf(shape)
      .map((cell) => textOf(textAt(shape, cell)))
      .filter(Boolean)
      .map(quote)
      .join(", ");
  if (isPicture(shape)) return quote(shape.picture.description || textOf(shape.text));
  return quote(textOf(shape.text));
}

/** What is on the sheet, in lines a model can read and point at. */
export function described(
  drawing: Drawing,
  names: SheetNames,
  selected: ReadonlySet<string> = new Set(),
): string {
  if (!drawing.items.length) return "The sheet is empty.";
  const mark = (id: string) => (selected.has(id) ? " (selected)" : "");
  const shapes = drawing.items.filter(isShape).map((shape) => {
    const part = partOf(drawing, shape)?.name;
    const within = part ? ` in ${quote(part)}` : "";
    const name = names.of(shape.id, "s");
    return `- ${name} [${kindOf(shape)}] ${saying(shape)}${within}${mark(shape.id)}`;
  });
  const end = (one: End) =>
    onShape(one) ? names.of(one.shape, "s") : "(a place on the sheet)";
  const arrows = drawing.items.filter(isArrow).map((arrow) => {
    const text = arrow.text.length ? ` ${quote(textOf(arrow.text))}` : "";
    const name = names.of(arrow.id, "r");
    return `- ${name}: ${end(arrow.from)} -> ${end(arrow.to)}${text}${mark(arrow.id)}`;
  });
  const lines = [
    "Shapes:",
    ...shapes,
    ...(arrows.length ? ["Arrows:", ...arrows] : []),
  ];
  let used = 0;
  const fits = lines.findIndex((line) => (used += line.length + 1) > ROOM);
  return fits < 0
    ? lines.join("\n")
    : `${lines.slice(0, fits).join("\n")}\n(${lines.length - fits} more lines left out)`;
}

/** Every word on the sheet: what is there already needs no other source. */
export const wordsOn = (drawing: Drawing): string =>
  drawing.items
    .flatMap((item) => textsOf(item).map(textOf))
    .filter(Boolean)
    .join("\n");
