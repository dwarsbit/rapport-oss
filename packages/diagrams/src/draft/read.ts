import {
  ROLES,
  type Draft,
  type DraftArrow,
  type DraftShape,
  type Role,
} from "./draft";

/** The most a draft can hold: a figure in a paper has far fewer. */
export const MOST_SHAPES = 80;
const MOST_ARROWS = 200;
const MOST_WORDS = 400;
const MOST_NAME = 80;

/** What is wrong with a draft, in words for the model that wrote it. */
export class DraftProblem extends Error {
  override name = "DraftProblem";
}

type Fields = Record<string, unknown>;
export const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A text, or a number that should have been one. */
export function words(value: unknown, most = MOST_WORDS): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value)
    .replace(/\r\n?|\\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[^\S\n]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, most);
}
export const listOf = (value: unknown, name: string): Fields[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every(isFields))
    throw new DraftProblem(`"${name}" must be a list of objects.`);
  return value;
};
export const roleOf = (value: unknown): Role =>
  ROLES.find((role) => role === value) ?? "step";

export function readShape(fields: Fields): DraftShape {
  const id = words(fields.id, MOST_NAME);
  if (!id) throw new DraftProblem("A shape has no id.");
  if (id.includes(">")) throw new DraftProblem(`The id "${id}" can't have a ">".`);
  const text = words(fields.text);
  if (!text) throw new DraftProblem(`Shape "${id}" has no text.`);
  const [part, from] = [words(fields.in, MOST_NAME), words(fields.from, 1000)];
  return {
    id,
    is: roleOf(fields.is),
    text,
    ...(part ? { in: part.replaceAll("\n", " ") } : {}),
    ...(from ? { from: from.replaceAll("\n", " ") } : {}),
  };
}
export function readArrow(fields: Fields): DraftArrow {
  const [from, to] = [words(fields.from, MOST_NAME), words(fields.to, 2 * MOST_NAME)];
  if (!from || !to) throw new DraftProblem('An arrow needs a "from" and a "to".');
  const text = words(fields.text, MOST_NAME).replaceAll("\n", " ");
  return { from, to: to.replace(/\s*(?:->|>)\s*/, ">"), ...(text ? { text } : {}) };
}

/** Shapes with ids of their own. */
export function readShapes(value: unknown, name: string): DraftShape[] {
  const shapes = listOf(value, name).map(readShape);
  if (shapes.length > MOST_SHAPES)
    throw new DraftProblem(`At most ${MOST_SHAPES} shapes, not ${shapes.length}.`);
  const seen = new Set<string>();
  for (const { id } of shapes) {
    if (seen.has(id)) throw new DraftProblem(`Two shapes have the id "${id}".`);
    seen.add(id);
  }
  return shapes;
}

/** Arrows between shapes that are there, each once. */
export function readArrows(
  value: unknown,
  name: string,
  known: (id: string) => boolean,
): DraftArrow[] {
  const arrows = listOf(value, name).map(readArrow);
  if (arrows.length > MOST_ARROWS)
    throw new DraftProblem(`At most ${MOST_ARROWS} arrows, not ${arrows.length}.`);
  const seen = new Set<string>();
  return arrows.filter(({ from, to }) => {
    for (const id of [from, ...to.split(">")])
      if (!known(id))
        throw new DraftProblem(`Arrow ${from} -> ${to}: there is no shape "${id}".`);
    const key = `${from} ${to}`;
    if (from === to || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Reads what a model wrote as a draft. Small slips are put right; what would change the meaning,
 * such as an arrow to a shape that isn't there, throws a `DraftProblem` that the model can act on.
 */
export function readDraft(value: unknown): Draft {
  if (!isFields(value)) throw new DraftProblem("The draft must be an object.");
  const shapes = readShapes(value.shapes, "shapes");
  if (!shapes.length) throw new DraftProblem("The draft has no shapes.");
  const ids = new Set(shapes.map(({ id }) => id));
  const arrows = readArrows(value.arrows, "arrows", (id) => ids.has(id));
  const model = value.model === true;
  for (const { from, to } of arrows) {
    if (!to.includes(">")) continue;
    if (!model)
      throw new DraftProblem(
        `Arrow ${from} -> ${to}: only a model ("model": true) has arrows to an arrow.`,
      );
    const [a, b, more] = to.split(">");
    if (more || !arrows.some((one) => one.from === a && one.to === b))
      throw new DraftProblem(`Arrow ${from} -> ${to}: there is no arrow ${a} -> ${b}.`);
  }
  const parts = value.parts === "lanes" || value.parts === "frames";
  const named = shapes.some((one) => one.in);
  return {
    way: value.way === "right" ? "right" : "down",
    ...(parts
      ? { parts: value.parts as Draft["parts"] }
      : named
        ? { parts: "frames" }
        : {}),
    ...(model ? { model } : {}),
    shapes,
    arrows,
  };
}
