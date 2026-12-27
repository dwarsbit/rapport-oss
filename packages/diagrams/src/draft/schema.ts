import { ROLES } from "./draft";

const text = (description: string) => ({ type: "string", description });
const flag = (description: string) => ({ type: "boolean", description });
const oneOf = (values: readonly string[], description: string) => ({
  type: "string",
  enum: values,
  description,
});
const list = (
  properties: object,
  required: readonly string[],
  description: string,
) => ({
  type: "array",
  description,
  items: { type: "object", properties, required },
});

const is = oneOf(
  ROLES,
  "What it is. start and end: where a process begins and ends. step: something that is done. " +
    "decision: a question with an arrow for each answer. data: data that is kept. document: a " +
    "form, a report or a file. side: a note beside a step, such as who was left out. idea: a " +
    "concept or a variable.",
);
const words = text(
  "Its words, short: at most about 8. For a list, a first line and then a line for each item. " +
    "Write numbers exactly as the text does.",
);
const from = text(
  "The words it comes from, copied exactly from what the user wrote: at most 12 words.",
);
const part = text("The lane or phase it is in, by name.");
const shapes = (description: string) =>
  list(
    {
      id: text("A short id of its own, such as a or b2."),
      is,
      text: words,
      in: part,
      from,
    },
    ["id", "is", "text"],
    description,
  );
const arrows = (description: string) =>
  list(
    {
      from: text("The id of the shape it starts at."),
      to: text("The id of the shape it goes to."),
      text: text("Words beside it, such as Yes. Leave it out when there are none."),
    },
    ["from", "to"],
    description,
  );
const way = oneOf(
  ["down", "right"],
  "Which way the arrows go. down for most flow charts, right for phases, lanes and models.",
);

/** The JSON Schema of a draft, for `readDraft`. */
export const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    way,
    parts: oneOf(
      ["lanes", "frames"],
      "What the names in `in` are. lanes: who does what, a lane for each person. frames: phases, " +
        "a frame around each. Leave it out when there are neither.",
    ),
    model: flag(
      "True for a research model or a causal diagram: variables that influence each other instead " +
        'of steps. Only there an arrow may go to another arrow, as "to": "a>b", for an effect ' +
        "that a third variable makes stronger or weaker.",
    ),
    shapes: shapes("All shapes, in reading order."),
    arrows: arrows("All arrows."),
  },
  required: ["way", "shapes", "arrows"],
};

/** The JSON Schema of a change, for `readChange`. */
export const CHANGE_SCHEMA = {
  type: "object",
  properties: {
    add: shapes("New shapes, with ids that aren't on the sheet yet."),
    arrows: arrows("New arrows, between new shapes and shapes on the sheet."),
    set: list(
      { id: text("Its id on the sheet."), text: words, is, in: part, from },
      ["id"],
      "Shapes and arrows that get other words, another look or another lane or phase. Give only " +
        "what changes.",
    ),
    remove: {
      type: "array",
      items: { type: "string" },
      description:
        "Ids of shapes and arrows to take away. The arrows of a shape go with it. When a step " +
        "comes between two others, remove the arrow that joined those.",
    },
    way,
    layout: oneOf(
      ["tidy", "keep"],
      "keep leaves every shape where it is: for a drawing in which the places have a meaning, or " +
        "when the user asks for it. Otherwise new and moved shapes are laid out by themselves.",
    ),
  },
};
