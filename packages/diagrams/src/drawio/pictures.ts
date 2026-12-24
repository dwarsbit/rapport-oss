import { isPicture, newPicture, type Box, type Drawing, type Mask } from "../model";
import { bringIn, MOST_TEXT, type Pixels } from "../pixels";
import { number, type Style } from "./cells";
import type { Page } from "./page";

/** A picture in a file: a dashed box keeps its place until its pixels are read. */
export interface Asked {
  src: string;
  /** How much of each side is cut off, from 0 to 1: top, right, bottom, left. */
  cut: readonly [number, number, number, number] | null;
  mask: Mask;
  /** It fills its box, also when it has another shape than the picture. */
  fills: boolean;
  /** The line around it. */
  border: { line: string; lineWidth: number } | null;
}

/** `inset(10% 0% 25% 0% round 50%)`: the part that shows, and how round its corners are. */
export function readClip(style: Style): Pick<Asked, "cut" | "mask"> {
  const mask = style.get("rounded") === "1" ? "rounded" : "rectangle";
  const [, sides, , round] =
    /^inset\(([^)r]+)(round\s+([\d.]+)[^)]*)?\)/.exec(style.get("clipPath") ?? "") ??
    [];
  if (!sides) return { cut: null, mask };
  const [top = 0, right = top, bottom = top, left = right] = sides
    .trim()
    .split(/\s+/)
    .map((side) => Math.min(1, Math.max(0, number(side) / 100)));
  const radius = number(round);
  return {
    cut:
      top + bottom < 1 && left + right < 1 && top + right + bottom + left > 0
        ? [top, right, bottom, left]
        : null,
    mask: radius >= 50 ? "circle" : radius > 0 ? "rounded" : mask,
  };
}

/**
 * The picture in an address of a style, which leaves out the `;base64` of other addresses. Null for
 * one that is on the web or in the program: we don't fetch what a file points at.
 */
export function pictureIn(src: string): Blob | null {
  const [, type, content] = /^data:(image\/[\w.+-]+),(.+)$/s.exec(src) ?? [];
  if (!type || !content) return null;
  try {
    if (/^\s*(?:<|%3c)/i.test(content))
      return new Blob([decodeURIComponent(content)], { type });
    return new Blob([Uint8Array.from(atob(content), (one) => one.charCodeAt(0))], {
      type,
    });
  } catch {
    return null;
  }
}

/** The page with the pictures its file holds. Those it only points at stay dashed boxes. */
export async function withPictures(
  page: Page,
  read: typeof bringIn = bringIn,
): Promise<Page> {
  const { pictures, drawing } = page;
  // One picture can be on a page many times.
  const largest = new Map<string, number>();
  for (const item of drawing.items) {
    const asked = pictures.get(item.id);
    if (!asked || item.kind === "arrow") continue;
    const [top, right, bottom, left] = asked.cut ?? [0, 0, 0, 0];
    const side = Math.max(
      item.width / (1 - left - right),
      item.height / (1 - top - bottom),
    );
    largest.set(asked.src, Math.max(side, largest.get(asked.src) ?? 0));
  }
  const pixels = new Map<string, Pixels | null>();
  let room = MOST_TEXT;
  for (const [src, side] of largest) {
    const file = pictureIn(src);
    const found = file && (await read(file, room, side).catch(() => null));
    pixels.set(src, found);
    room -= found?.src.length ?? 0;
  }
  const items = drawing.items.map((item): Drawing["items"][number] => {
    const asked = pictures.get(item.id);
    const found = asked && pixels.get(asked.src);
    if (!found || item.kind === "arrow") return item;
    const { natural: _, ...picture } = found;
    const { cut, mask, fills, border } = asked;
    const crop = cut && {
      x: cut[3] * picture.width,
      y: cut[0] * picture.height,
      width: (1 - cut[1] - cut[3]) * picture.width,
      height: (1 - cut[0] - cut[2]) * picture.height,
    };
    return {
      ...newPicture(
        { ...picture, crop, mask },
        fills ? item : fitted(crop ?? picture, item),
        {
          groups: item.groups,
          ...(border
            ? { color: { fill: null, line: border.line }, lineWidth: border.lineWidth }
            : {}),
        },
      ),
      id: item.id,
    };
  });
  const left = new Set(
    items.flatMap((item) =>
      pictures.has(item.id) && !isPicture(item) ? [item.id] : [],
    ),
  );
  return {
    ...page,
    drawing: { ...drawing, items },
    pictures: new Map([...pictures].filter(([id]) => left.has(id))),
    differences: page.differences.flatMap((one) =>
      one.what !== "picture"
        ? [one]
        : left.size
          ? [{ ...one, count: left.size, items: [...left] }]
          : [],
    ),
  };
}

/** The largest box of the picture's own shape in another one, in its middle. */
function fitted(
  of: { width: number; height: number },
  { x, y, width, height }: Box,
): Box {
  const scale = Math.min(width / of.width, height / of.height);
  const [wide, high] = [of.width * scale, of.height * scale];
  return {
    x: x + (width - wide) / 2,
    y: y + (height - high) / 2,
    width: wide,
    height: high,
  };
}
