import { cropOf, inPicture } from "../crop";
import { textAt, withCellText, type Cell } from "../grid";
import { visibleLabels } from "../labels";
import {
  hasGrid,
  isPicture,
  type Item,
  type PictureShape,
  type Point,
  type Run,
} from "../model";
import type { Spot } from "../model";

/** Which words of an item: those of a cell, or of a label on its picture. Null for its own. */
export type Place = Cell | number | null;

/** The words someone works on. A shape with rows and columns has them only in its cells. */
export function wordsOf(item: Item, place: Place): readonly Run[] {
  if (hasGrid(item)) return isCell(place) ? textAt(item, place) : [];
  return typeof place === "number" && isPicture(item)
    ? (item.picture.labels[place]?.text ?? [])
    : item.text;
}

export function withWords(item: Item, place: Place, text: Run[]): Item {
  if (hasGrid(item)) return isCell(place) ? withCellText(item, place, text) : item;
  return typeof place === "number" && isPicture(item)
    ? withLabel(item, place, (spot) => ({ ...spot, text }))
    : { ...item, text };
}
const isCell = (place: Place): place is Cell => typeof place === "object" && !!place;

export const withLabel = (
  shape: PictureShape,
  index: number,
  change: (label: Spot) => Spot,
): PictureShape =>
  withLabels(
    shape,
    shape.picture.labels.map((label, i) => (i === index ? change(label) : label)),
  );

export const withLabels = (shape: PictureShape, labels: Spot[]): PictureShape => ({
  ...shape,
  picture: { ...shape.picture, labels },
});

export const withoutLabel = (shape: PictureShape, index: number): PictureShape =>
  withLabels(
    shape,
    shape.picture.labels.filter((_, i) => i !== index),
  );

/** The spot under a place on the sheet, in the picture's pixels and in the part that shows. */
export function spotAt(shape: PictureShape, at: Point): Point {
  const { x, y, width, height } = cropOf(shape.picture);
  const inside = inPicture(shape, at);
  return {
    x: Math.max(x, Math.min(inside.x, x + width)),
    y: Math.max(y, Math.min(inside.y, y + height)),
  };
}

/** Where a label goes without a pointer: in the middle, or beside the one that is there. */
export function freeSpot(shape: PictureShape): Point {
  const { labels } = shape.picture;
  const taken = visibleLabels(shape).map((index) => labels[index]!);
  let at = { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
  for (let i = 0; i < taken.length; i++) {
    const spot = spotAt(shape, at);
    const near = ({ x, y }: Spot) => Math.abs(x - spot.x) + Math.abs(y - spot.y) < 2;
    if (!taken.some(near)) break;
    at = { x: at.x + 16, y: at.y + 16 };
  }
  return at;
}
