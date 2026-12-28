import { toolkit, type Tool, type ToolArgs } from "@scholarkit/assistant";
import { t } from "@scholarkit/i18n";
import {
  CHANGE_SCHEMA,
  changedBy,
  described,
  DRAFT_SCHEMA,
  drawn,
  placedBeside,
  readChange,
  readDraft,
  roleIn,
  wordsOn,
  type Check,
  type Drafted,
  type SheetNames,
} from "../draft";
import { removed } from "../editor/arrange";
import { EMPTY, isArrow, isShape, onShape, textOf, type Drawing } from "../model";

/** Something on the sheet that the user's text doesn't say. */
export interface Flag {
  id: string;
  /** What it says; the flag is off once that changes. */
  words: string;
  /** Its numbers that the text doesn't have. */
  unknown: readonly string[];
}
/** What the assistant did to the sheet with one question. */
export interface DrawnCard {
  /** The question it was for. */
  turn: number;
  /** How many new shapes there are. None when it only changed something. */
  shapes: number;
  /** All that it added. */
  fresh: ReadonlySet<string>;
  /** The sheet after it. While it is still this one, it can be taken back. */
  after: Drawing;
  checks: ReadonlyMap<string, Check>;
  flags: readonly Flag[];
  /** Whether it says any number at all. */
  hasNumbers: boolean;
}

/** The sheet, as the tools reach it. */
export interface AskHost {
  drawing: () => Drawing;
  /**
   * Puts the changed drawing on the sheet, as one step to undo. With `again`, it takes the place
   * of that earlier step, if nothing was done since.
   */
  apply: (next: Drawing, again: Drawing | null) => void;
  /** A question that did something did more: its card changes. */
  update: (card: DrawnCard, next: DrawnCard) => void;
}
/** The question that is being answered. */
export interface Asked {
  /** Counts the questions. */
  turn: number;
  /** All the user wrote in this conversation. */
  said: string;
  /** What this question did so far. */
  card: DrawnCard | null;
}

/** A text this long is one to draw from: then a shape needs words of it. */
const A_TEXT = 200;

/** What isn't in the text, of the shapes and arrows that are still there. */
export function flagsOf(
  drawing: Drawing,
  checks: ReadonlyMap<string, Check>,
  said: string,
): Flag[] {
  return drawing.items.flatMap((item) => {
    const check = checks.get(item.id);
    if (!check) return [];
    const { from, unknown } = check;
    const unfounded = isShape(item) && from === null && said.length > A_TEXT;
    return unknown.length || unfounded
      ? [{ id: item.id, words: textOf(item.text), unknown }]
      : [];
  });
}

const told = (flags: readonly Flag[], drawing: Drawing, names: SheetNames) =>
  flags
    .map(({ id, unknown }) => {
      const name = names.of(id, "s");
      return unknown.length
        ? `- ${name}: ${unknown.join(", ")} isn't in the user's text`
        : `- ${name}: its "from" isn't in the user's text word for word`;
    })
    .join("\n") || (drawing.items.length ? "Nothing." : "");

/** What looks wrong in the flow of the shapes that were just drawn, for the model to look at again. */
export function flowNotes(
  drawing: Drawing,
  drawnNow: { has: (id: string) => boolean },
  names: SheetNames,
): string[] {
  const arrows = drawing.items.filter(isArrow);
  if (!arrows.length) return [];
  const count = (id: string, end: "from" | "to") =>
    arrows.filter((arrow) => {
      const at = arrow[end];
      return onShape(at) && at.shape === id;
    }).length;
  return drawing.items.filter(isShape).flatMap((shape) => {
    const role = roleIn(shape);
    if (!drawnNow.has(shape.id) || !role || role === "idea") return [];
    const [into, out] = [count(shape.id, "to"), count(shape.id, "from")];
    const name = names.of(shape.id, "s");
    if (into + out === 0) return [`- ${name}: no arrow joins it to the rest`];
    if (into > 1 && out > 1 && role !== "decision")
      return [
        `- ${name}: ${into} arrows come together in it and ${out} leave it. If those are groups that stay apart, each group needs a shape of its own here`,
      ];
    return [];
  });
}

export function diagramKit(host: AskHost, names: SheetNames, asked: () => Asked) {
  /** Puts it on the sheet, and says how it went: to the model, and on the card for the user. */
  const done = ({ drawing, ids, checks }: Drafted, shapes: number) => {
    const now = asked();
    const { card, said, turn } = now;
    const before = new Set(host.drawing().items.map(({ id }) => id));
    host.apply(drawing, card?.after ?? null);
    ids.forEach((id, name) => names.give(id, name));
    const all = new Map([...(card?.checks ?? []), ...checks]);
    const flags = flagsOf(drawing, all, said);
    const next: DrawnCard = {
      turn,
      shapes,
      fresh: new Set([
        ...(card?.fresh ?? []),
        ...drawing.items.map(({ id }) => id).filter((id) => !before.has(id)),
      ]),
      after: drawing,
      checks: all,
      flags,
      hasNumbers: drawing.items.some(
        ({ id, text }) => all.has(id) && /\d/.test(textOf(text)),
      ),
    };
    now.card = next;
    if (card) host.update(card, next);
    const notes = flowNotes(drawing, all, names);
    const flow = notes.length ? `\n\n[Look at these again]\n${notes.join("\n")}` : "";
    const result = `Done, and the user sees it.\n\n[Not found in the user's text]\n${told(flags, drawing, names)}${flow}\n\n[On the sheet now]\n${described(drawing, names)}`;
    return card ? result : { result, attachment: next };
  };

  const draw: Tool<DrawnCard> = {
    name: "draw_diagram",
    description:
      "Draws a new diagram on the user's sheet, laid out by the editor. It goes beside what is there, or with replace: true in its place.",
    parameters: {
      ...DRAFT_SCHEMA,
      properties: {
        ...DRAFT_SCHEMA.properties,
        replace: {
          type: "boolean",
          description: "Takes away everything that is on the sheet now.",
        },
      },
    },
    kind: "propose",
    run: (args: ToolArgs) => {
      const before = host.drawing();
      const { card, said } = asked();
      const replace = args.replace === true;
      const draft = readDraft(args);
      const made = drawn(draft, replace ? `${said}\n${wordsOn(before)}` : said);
      // Another try within one question only takes the place of the first.
      const again = replace && card?.after === before;
      const base = !replace ? before : again ? removed(before, card.fresh) : EMPTY;
      const left = new Set(base.items.map(({ id }) => id));
      before.items.forEach(({ id }) => left.has(id) || names.forget(id));
      const drawing = placedBeside(base, made.drawing);
      const shapes = draft.shapes.length + (again ? 0 : (card?.shapes ?? 0));
      return Promise.resolve(done({ ...made, drawing }, shapes));
    },
    describe: (_args, result) =>
      result.startsWith("Error")
        ? t("Tried to draw the diagram")
        : t("Drew the diagram"),
  };

  const change: Tool<DrawnCard> = {
    name: "change_diagram",
    description:
      "Changes the diagram on the user's sheet: adds shapes and arrows, gives them other words, another look or another lane, and takes them away. All that isn't named stays.",
    parameters: CHANGE_SCHEMA,
    kind: "propose",
    run: (args: ToolArgs) => {
      const before = host.drawing();
      const wanted = readChange(args, before, names);
      const made = changedBy(before, wanted, names, asked().said);
      return Promise.resolve(
        done(made, (asked().card?.shapes ?? 0) + wanted.add.length),
      );
    },
    describe: (_args, result) =>
      result.startsWith("Error")
        ? t("Tried to change the diagram")
        : t("Changed the diagram"),
  };
  return toolkit<DrawnCard>([draw, change]);
}

export const describeStart = (tool: string): string =>
  tool === "draw_diagram" ? t("Drawing the diagram…") : t("Changing the diagram…");
