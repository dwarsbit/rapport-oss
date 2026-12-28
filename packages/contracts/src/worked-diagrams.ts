// A diagram that a student draws: arrows between boxes that are in place, or between ones they
// pick from a list. Where a box stands never counts (apps/api/src/checking/diagrams.ts).

import { z } from "zod";
import { itemId, words } from "./primer-text.js";

export const DIAGRAM_MOST = {
  boxes: 16,
  arrows: 40,
  extraBoxes: 8,
  words: 12,
  text: 80,
  word: 40,
} as const;

const coordinate = z.number().finite().min(-20_000).max(20_000);
const side = z.number().finite().min(10).max(4000);
const boxText = words(DIAGRAM_MOST.text);
const arrowWord = words(DIAGRAM_MOST.word);

const place = z.object({ x: coordinate, y: coordinate, w: side, h: side });
/** Where a box is: its left top corner and its size. */
export type BoxPlace = z.infer<typeof place>;

export const diagramArrow = z.object({
  from: itemId,
  to: itemId,
  /** What the arrow does, such as "stimulates"; empty when arrows have no words. */
  word: arrowWord.default(""),
});
export type DiagramArrow = z.infer<typeof diagramArrow>;

/** What someone draws to ask one. */
export const diagramFields = {
  kind: z.literal("diagram"),
  boxes: z
    .array(place.extend({ id: itemId, text: boxText }))
    .max(DIAGRAM_MOST.boxes)
    .default([]),
  arrows: z.array(diagramArrow).max(DIAGRAM_MOST.arrows).default([]),
  /** Whether students pick the boxes from a list, and ones for it that don't belong. */
  pick: z.boolean().default(false),
  extraBoxes: z.array(boxText).max(DIAGRAM_MOST.extraBoxes).default([]),
  /** Words to choose from for an arrow that none of them has. */
  extraWords: z.array(arrowWord).max(DIAGRAM_MOST.words).default([]),
  wordsCount: z.boolean().default(true),
  /** Whether it matters which way an arrow points. */
  wayCounts: z.boolean().default(true),
};

/** The same without the arrows. Ids say nothing: the boxes go from A to Z. */
export const askedDiagramFields = {
  kind: z.literal("diagram"),
  /** Without a place it is one to pick from the list. */
  boxes: z.array(z.object({ id: z.string(), text: z.string(), at: place.nullable() })),
  /** What an arrow can say. Empty when words don't count. */
  words: z.array(z.string()),
  /** Whether arrows have a head. */
  way: z.boolean(),
};

const drawnFields = {
  /** Where the boxes are that the student put on the sheet, by the ids they got. */
  boxes: z
    .array(z.object({ id: itemId, x: coordinate, y: coordinate }))
    .max(DIAGRAM_MOST.boxes + DIAGRAM_MOST.extraBoxes),
  arrows: z.array(diagramArrow).max(DIAGRAM_MOST.arrows),
};
export const diagramAnswer = z.object({ kind: z.literal("diagram"), ...drawnFields });
export const diagramKey = z.object({ kind: z.literal("diagram"), ...drawnFields });

/** What is with one arrow that a student drew. */
export const arrowMark = z.enum([
  "right",
  /** Between the right boxes, but it does something else there. */
  "word",
  /** The other way round. */
  "way",
  /** Nothing goes there. */
  "extra",
]);
export type ArrowMark = z.infer<typeof arrowMark>;

export const diagramEvidence = z.object({
  is: z.literal("diagram"),
  /** One for each arrow of the answer. */
  arrows: z.array(arrowMark),
  /** Arrows there have to be, and how many nothing was drawn for. */
  of: z.number().int(),
  missing: z.number().int(),
  /** Boxes on the sheet that don't belong, and how many still have to come. */
  wrongBoxes: z.array(z.string()),
  missingBoxes: z.number().int(),
});
export type DiagramEvidence = z.infer<typeof diagramEvidence>;
