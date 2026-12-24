import { middle } from "../geometry";
import {
  isArrow,
  isShape,
  onShape,
  type Box,
  type Drawing,
  type End,
  type Shape,
} from "../model";
import { isMessage } from "../editor/arrange";
import { shapesOf } from "../scene";
import { LIFE } from "../shapes";
import { labelOf, type Unit } from "./units";

/** From one message to the next. */
const STEP = 44;
const BETWEEN = 48;

/** Lifelines side by side, and their messages level and evenly under each other. */
export function inSequence(drawing: Drawing, units: readonly Unit[]): Drawing {
  const lines = units
    .flatMap(({ shape }) => (shape?.kind === "lifeline" ? [shape] : []))
    .sort((a, b) => middle(a).x - middle(b).x);
  if (lines.length < 2) return drawing;
  const order = new Map(lines.map(({ id }, i) => [id, i]));
  const shapes = shapesOf(drawing);
  const heightOf = (end: End) => {
    if (!onShape(end)) return end.y;
    const { y, height } = shapes.get(end.shape)!;
    return y + height * (end.at ?? 0.5);
  };
  const messages = drawing.items
    .filter(isArrow)
    .filter(
      (arrow) =>
        isMessage(arrow, shapes) &&
        [arrow.from, arrow.to].every((end) => onShape(end) && order.has(end.shape)),
    )
    .map((arrow) => ({ arrow, y: (heightOf(arrow.from) + heightOf(arrow.to)) / 2 }))
    .sort((a, b) => a.y - b.y);
  if (!messages.length) return drawing;

  /** The room for the messages after each line. */
  const room = lines.map(() => 0);
  for (const { arrow } of messages) {
    const [one, two] = [arrow.from, arrow.to].map((end) =>
      onShape(end) ? order.get(end.shape)! : 0,
    ) as [number, number];
    // One back to its own line has its words at the right of it.
    if (Math.abs(one - two) > 1) continue;
    const at = Math.min(one, two);
    room[at] = Math.max(room[at]!, (labelOf(arrow)?.width ?? 0) + 60);
  }
  /* A message back to its own line takes the height of two. */
  const levels = new Map<string, readonly [number, number]>();
  let y = LIFE;
  for (const { arrow } of messages) {
    const start = y + STEP;
    const itself =
      onShape(arrow.from) && onShape(arrow.to) && arrow.from.shape === arrow.to.shape;
    y = itself ? start + STEP / 2 : start;
    const back = itself && heightOf(arrow.from) > heightOf(arrow.to);
    levels.set(arrow.id, back ? [y, start] : [start, y]);
  }
  const height = y + STEP;
  const top = Math.min(...lines.map((line) => line.y));
  const places = new Map<string, Partial<Box>>();
  let x = middle(lines[0]!).x;
  lines.forEach((line, i) => {
    const before = lines[i - 1];
    if (before) x += Math.max((before.width + line.width) / 2 + BETWEEN, room[i - 1]!);
    places.set(line.id, { x: x - line.width / 2, y: top, height });
  });
  return {
    items: drawing.items.map((item) => {
      if (isShape(item)) {
        const place = places.get(item.id);
        return place ? ({ ...item, ...place } as Shape) : item;
      }
      const level = levels.get(item.id);
      if (!level) return item;
      const [from, to] = level;
      return {
        ...item,
        from: { ...item.from, at: from / height } as End,
        to: { ...item.to, at: to / height } as End,
        tracks: [],
        through: [],
      };
    }),
  };
}
