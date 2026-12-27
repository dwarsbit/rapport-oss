import { boxAround, grown, middle, touches } from "../geometry";
import {
  newArrow,
  newShape,
  tidyText,
  type Box,
  type ColorName,
  type Drawing,
  type Item,
  type Shape,
  type ShapeKind,
} from "../model";
import { fitted } from "../shapes";
import { tidied, type Way } from "../tidy";
import { checked, type Check } from "./check";

/** What a shape of a draft is, as the assistant says it. How it looks is ours. */
export const LOOKS = {
  start: { kind: "pill", color: "petrol", size: [160, 44] },
  step: { kind: "rounded", color: "white", size: [170, 52] },
  decision: { kind: "diamond", color: "ochre", size: [180, 92] },
  data: { kind: "cylinder", color: "slate", size: [140, 80] },
  document: { kind: "document", color: "white", size: [150, 66] },
  side: { kind: "rounded", color: "gray", size: [190, 52] },
  end: { kind: "pill", color: "plum", size: [160, 44] },
  idea: { kind: "ellipse", color: "white", size: [150, 66] },
} as const satisfies Record<
  string,
  { kind: ShapeKind; color: ColorName; size: readonly [number, number] }
>;
export type Role = keyof typeof LOOKS;
export const ROLES = Object.keys(LOOKS) as Role[];

export interface DraftShape {
  id: string;
  is: Role;
  text: string;
  /** Who does it, or the phase it is in. */
  in?: string;
  /** The words of the text it comes from. */
  from?: string;
}
export interface DraftArrow {
  from: string;
  /** A shape, or in a model the arrow it changes, as "from>to". */
  to: string;
  text?: string;
}
export interface Draft {
  way: "down" | "right";
  /** What the names in `in` are: people in lanes, or phases in frames. */
  parts?: "lanes" | "frames";
  /** Things that influence each other, instead of steps. */
  model?: boolean;
  shapes: DraftShape[];
  arrows: DraftArrow[];
}
export interface Drafted {
  drawing: Drawing;
  way: Way | null;
  /** The shape on the sheet for each id in the draft. */
  ids: Map<string, string>;
  /** By shape on the sheet: how it holds against the text. */
  checks: Map<string, Check>;
}

export const [ROW, COLUMN] = [130, 260];
const SIZE = 13;

/** A number stays on one line with its letter. */
const kept = (text: string) => text.replace(/\b(n|N) ?= ?(\d)/g, "$1\u00a0=\u00a0$2");
/** The words of a shape: the first of more lines is a heading over the others. */
export function wordsOf(text: string) {
  const [first, ...more] = kept(text).split("\n");
  return tidyText(
    more.length
      ? [{ text: first!, bold: true }, { text: `\n${more.join("\n")}` }]
      : [{ text: first! }],
  );
}

/** A shape of a draft, around a place on the sheet. */
export function shapeOf(one: DraftShape, x: number, y: number): Shape {
  const { kind, color, size } = LOOKS[one.is];
  const [, height] = size;
  const list = one.text.includes("\n");
  // The ends of a pill are lost to its words, so more of them need a wider one.
  const long = kind === "pill" && one.text.length > 24;
  const width = list ? 220 : long ? Math.min(260, 60 + one.text.length * 6) : size[0];
  const box = { x: x - width / 2, y: y - height / 2, width, height };
  return fitted(
    newShape(list && kind === "pill" ? "rounded" : kind, box, {
      color,
      size: SIZE,
      text: wordsOf(one.text),
      ...(list ? { align: "left" as const } : {}),
    }),
  );
}
export const arrowOf = (
  from: Parameters<typeof newArrow>[0],
  to: Parameters<typeof newArrow>[1],
  text: string | undefined,
  style: Parameters<typeof newArrow>[2] = {},
) => newArrow(from, to, { size: 12, ...(text ? { text: [{ text }] } : {}), ...style });

export const frameAround = (name: string, box: Box): Shape =>
  newShape("frame", grown(box, 20), { size: 12, text: [{ text: name, bold: true }] });

/** A model: causes at the left, what they lead to at the right, and what is between them above. */
function modelled(draft: Draft, text: string): Drafted {
  const links = draft.arrows.filter(({ to }) => !to.includes(">"));
  const effects = draft.arrows.filter(({ to }) => to.includes(">"));
  const ends = new Set(effects.flatMap(({ to }) => to.split(">")));
  /** What changes an arrow stands under that arrow, unless it has an arrow like it itself. */
  const under = new Map<string, string>();
  for (const { from, to } of effects)
    if (!ends.has(from) && !under.has(from)) under.set(from, to);

  const depth = new Map(draft.shapes.map(({ id }) => [id, 0]));
  for (let i = 0; i < draft.shapes.length; i++)
    for (const { from, to } of links) {
      const next = under.has(from) ? 0 : depth.get(from)! + 1;
      if (depth.get(to)! < next && next < draft.shapes.length) depth.set(to, next);
    }
  const columns = new Map<number, DraftShape[]>();
  for (const one of draft.shapes)
    if (!under.has(one.id)) {
      const at = depth.get(one.id)!;
      columns.set(at, [...(columns.get(at) ?? []), one]);
    }
  const most = Math.max(...[...columns.values()].map((all) => all.length));
  const goes = (a: string, b: string) =>
    links.some(({ from, to }) => from === a && to === b);
  /** What is between two others stands above the line that joins those. */
  const isBetween = ({ id }: DraftShape) =>
    links.some(
      ({ from, to }) =>
        to === id && links.some((next) => next.from === id && goes(from, next.to)),
    );

  const shapes = new Map<string, Shape>();
  const put = (one: DraftShape, x: number, y: number) =>
    shapes.set(one.id, shapeOf({ ...one, is: "idea" }, x, y));
  for (const [at, all] of columns)
    all.forEach((one, i) => {
      const row = i - (all.length - 1) / 2;
      put(one, at * 270, row * 170 - (isBetween(one) ? 150 + (most - 1) * 40 : 0));
    });
  const half = (to: string) => {
    const [a, b] = to.split(">").map((id) => middle(shapes.get(id)!));
    return { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
  };
  for (const one of draft.shapes) {
    const to = under.get(one.id);
    if (!to) continue;
    const { x, y } = half(to);
    // As near below the arrow as there is room.
    for (let by = 170; by < 170 + 40 * draft.shapes.length; by += 40) {
      put(one, x, y + by);
      const own = grown(shapes.get(one.id)!, 24);
      if (![...shapes].some(([id, other]) => id !== one.id && touches(own, other)))
        break;
    }
  }
  const arrows = draft.arrows.map(({ from, to, text: label }) =>
    arrowOf(
      { shape: shapes.get(from)!.id },
      to.includes(">") ? half(to) : { shape: shapes.get(to)!.id },
      label,
      {
        route: "straight",
        // Beside the place where another arrow meets it.
        ...(effects.some((one) => one.to === `${from}>${to}`) ? { labelAt: 0.3 } : {}),
      },
    ),
  );
  const drawing = { items: [...shapes.values(), ...arrows] };
  return { drawing, way: null, ...about(draft, shapes, text) };
}

const about = (draft: Draft, shapes: ReadonlyMap<string, Shape>, text: string) => {
  const idOf = ({ id }: DraftShape) => shapes.get(id)!.id;
  return {
    ids: new Map(draft.shapes.map((one) => [one.id, idOf(one)])),
    checks: new Map(draft.shapes.map((one) => [idOf(one), checked(one, text)])),
  };
};

/** Shapes of one phase after each other, so the frames around them don't cross. */
function inPhases(shapes: readonly DraftShape[]): DraftShape[] {
  const names = [...new Set(shapes.map((one) => one.in ?? one))];
  return names.flatMap((name) => shapes.filter((one) => (one.in ?? one) === name));
}

/** Lays out a draft, and checks it against the text it was made from. */
export function drawn(draft: Draft, text: string): Drafted {
  if (draft.model) return modelled(draft, text);
  const hostOf = (one: DraftShape) =>
    one.is === "side"
      ? draft.shapes.find(
          ({ id, is }) =>
            is !== "side" &&
            draft.arrows.some(({ from, to }) => from === id && to === one.id),
        )
      : undefined;
  const names = [...new Set(draft.shapes.flatMap((one) => one.in ?? []))];
  const lanes = draft.parts === "lanes" && names.length > 1;
  const frames = draft.parts === "frames" && names.length > 0;
  // What stands beside a step is in the same phase as that step.
  const all = draft.shapes.map((one) => {
    const { in: own, ...rest } = one;
    const part = frames ? (hostOf(one) ?? one).in : own;
    return part ? { ...rest, in: part } : rest;
  });
  const order: DraftShape[] = frames ? inPhases(all) : all;

  // Tidy up keeps a box beside its step when it finds it there.
  const down = draft.way === "down";
  const rows = new Map<string, number>();
  for (const one of order) if (lanes || !hostOf(one)) rows.set(one.id, rows.size);
  const beside = new Map<string, number>();
  const shapes = new Map<string, Shape>();
  for (const one of order) {
    const own = rows.get(one.id);
    const host = own === undefined ? hostOf(one)!.id : one.id;
    const at = rows.get(host)!;
    const over = own === undefined ? (beside.get(host) ?? 0) + 1 : 0;
    beside.set(host, over);
    const lane = Math.max(0, names.indexOf(one.in ?? ""));
    const [x, y] = lanes
      ? [160 + at * COLUMN, (lane + 0.5) * ROW]
      : down
        ? [over * COLUMN * 1.2, at * ROW]
        : [at * COLUMN, over * ROW];
    shapes.set(one.id, shapeOf(one, x, y));
  }
  const arrows = draft.arrows.map(({ from, to, text: label }) =>
    arrowOf({ shape: shapes.get(from)!.id }, { shape: shapes.get(to)!.id }, label),
  );
  const back: Item[] = [];
  if (lanes) {
    const [width, height] = [100 + rows.size * COLUMN, names.length * ROW];
    const holder = newShape("lanes", { x: 0, y: 0, width, height }, { color: "slate" });
    const cells = names.map((name) => [[{ text: name, bold: true }], []]);
    const grid = { ...holder.grid!, rows: names.map(() => ROW), cells };
    back.push({ ...holder, grid });
  } else if (frames)
    for (const name of names) {
      const inside = order.filter((one) => one.in === name);
      const box = boxAround(inside.map(({ id }) => shapes.get(id)!));
      if (box) back.push(frameAround(name, box));
    }
  const items = [...back, ...shapes.values(), ...arrows];
  const { drawing, way } = tidied({ items }, null, lanes ? null : draft.way);
  return { drawing, way, ...about(draft, shapes, text) };
}
