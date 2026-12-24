import { boxAround } from "../geometry";
import { wordsIn } from "../grid";
import {
  fromJson,
  hasGrid,
  isShape,
  newShape,
  textOf,
  textsOf,
  tidyText,
  toJson,
  type Drawing,
  type Item,
  type Point,
} from "../model";
import { drawingIn } from "../picture";
import { isPictureFile } from "../pixels";
import { boundsOf, shapesOf } from "../scene";
import { fitted } from "../shapes";
import { copied, moved, only, type Ids } from "./arrange";

/** Items for the clipboard, on their own: arrows let go of shapes that don't come along. */
const alone = (drawing: Drawing, ids: Ids): Drawing => ({
  items: copied(only(drawing, ids), shapesOf(drawing)),
});

/** What a copy puts on the clipboard: the items for a diagram, and their words for a text. */
export function written(drawing: Drawing, ids: Ids): { html: string; text: string } {
  const part = alone(drawing, ids);
  const text = part.items
    .flatMap((item) => (hasGrid(item) ? [wordsIn(item)] : textsOf(item).map(textOf)))
    .filter(Boolean)
    .join("\n");
  const escape = (value: string) =>
    value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  return {
    html: `<span data-figure="${escape(toJson(part))}">${escape(text).replaceAll("\n", "<br>")}</span>`,
    text,
  };
}

/** What was copied, where the browser won't let a menu read the clipboard. */
let kept: { html: string; text: string } | null = null;
export const keep = (copy: { html: string; text: string }) => {
  kept = copy;
};

/** The items on the clipboard: from a diagram, a diagram's file, or any other text as a text. */
export function read(html: string, text: string): readonly Item[] {
  const found = html.includes("data-figure")
    ? new DOMParser()
        .parseFromString(html, "text/html")
        .querySelector("[data-figure]")
        ?.getAttribute("data-figure")
    : null;
  try {
    const drawing = found
      ? fromJson(found)
      : text.trimStart().startsWith("<svg")
        ? drawingIn(text)
        : null;
    if (drawing) return drawing.items;
  } catch {
    // From a later version of the format: its words are still worth something.
  }
  const words = tidyText([{ text: text.trim().slice(0, 5000) }]);
  if (!words.length) return [];
  const box = { x: 0, y: 0, width: 260, height: 20 };
  const long = text
    .trim()
    .split(/\r?\n/)
    .some((line) => line.length > 60);
  return [
    fitted(newShape("text", box, { text: words, ...(long ? { wraps: true } : {}) })),
  ];
}

/**
 * The pictures on the clipboard. A program that copies words or cells often adds a picture of
 * them: then the words count.
 */
export const pasted = (
  files: readonly File[],
  html: string,
  text: string,
): readonly File[] =>
  html.includes("data-figure") || text.trim() ? [] : files.filter(isPictureFile);

/** Reads the clipboard for a menu: the browser may ask the person first, or refuse. */
export async function readClipboard(): Promise<{
  items: readonly Item[];
  files: readonly Blob[];
}> {
  try {
    const [item] = await navigator.clipboard.read();
    const of = async (type: string) =>
      item?.types.includes(type) ? (await item.getType(type)).text() : "";
    const [html, text] = [await of("text/html"), await of("text/plain")];
    const image = item?.types.find((type) => type.startsWith("image/"));
    const files = image
      ? pasted(
          [new File([await item!.getType(image)], "", { type: image })],
          html,
          text,
        )
      : [];
    return { files, items: files.length ? [] : read(html, text) };
  } catch {
    return { files: [], items: kept ? read(kept.html, kept.text) : [] };
  }
}

/** Copies of items, with their middle at a place, or moved over a little from where they were. */
export function placed(items: readonly Item[], at: Point | { by: number }): Item[] {
  const part: Drawing = { items: copied(items) };
  const shapes = shapesOf(part);
  const box = boxAround(
    part.items.map((item) => (isShape(item) ? item : boundsOf(item, shapes))),
  );
  if (!box) return [];
  const by =
    "by" in at
      ? { x: at.by, y: at.by }
      : {
          x: Math.round(at.x - box.x - box.width / 2),
          y: Math.round(at.y - box.y - box.height / 2),
        };
  return [...moved(part, new Set(part.items.map(({ id }) => id)), by).items];
}

/** The style copied with "Copy style". */
let style: Item | null = null;
export const copyStyle = (item: Item) => {
  style = item;
};
export const copiedStyle = () => style;
