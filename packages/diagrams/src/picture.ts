import { FAMILIES, type Face, type Style } from "./text";
import { familyOf, fontsIn, isBold, isItalic, loadFont } from "./fonts";
import { readyFor } from "./formula";
import { pathData } from "./geometry";
import { fromJson, toJson, type Drawing } from "./model";
import { sceneOf, type Mark, type Scene } from "./scene";
import { shownPixels } from "./pixels";
import { pixelsId, sourceOf } from "./svg";
import { subset } from "./ttf";

/** Text inside an SVG, also in its attributes. */
const escaped = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
/** In quotes of one kind, the other can stay: the JSON in the file is easy to read. */
const inSingle = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll("'", "&#39;");

const trim = (value: number) => Math.round(value * 100) / 100;

const fontAttributes = (face: Face | null, style: Style) =>
  [
    `font-family="${face ? FAMILIES[face] : "sans-serif"}"`,
    ...(isBold(style) ? ['font-weight="600"'] : []),
    ...(isItalic(style) ? ['font-style="italic"'] : []),
  ].join(" ");

type Shown = Awaited<ReturnType<typeof shownPixels>>;
/** The visible pixels of the pictures in some marks. */
async function shownIn(marks: readonly Mark[]): Promise<ReadonlyMap<Mark, Shown>> {
  const pictures = marks.filter((mark) => mark.is === "picture");
  return new Map(
    await Promise.all(
      pictures.map(async (mark) => [mark, await shownPixels(mark)] as const),
    ),
  );
}

function written(mark: Mark, shown: ReadonlyMap<Mark, Shown>): string {
  if (mark.is === "picture") {
    const { src, box } = shown.get(mark)!;
    const id = pixelsId(mark.id);
    const { mask, description } = mark.picture;
    const cut = mask !== "rectangle";
    const says = description ? ` role="img" aria-label="${escaped(description)}"` : "";
    // The older name of the link: programs for print read no other.
    const image = `<image id="${id}"${says} x="${trim(box.x)}" y="${trim(box.y)}" width="${trim(box.width)}" height="${trim(box.height)}" preserveAspectRatio="none"${cut ? ` clip-path="url(#${id}-edge)"` : ""} xlink:href="${src}"/>`;
    return cut
      ? `<clipPath id="${id}-edge"><path d="${pathData(mark.edge)}"/></clipPath>${image}`
      : image;
  }
  if (mark.is === "path") {
    const { path, fill, line, width, dash } = mark;
    const stroke = line
      ? ` stroke="${line}" stroke-width="${trim(width)}" stroke-linejoin="round"${
          dash.length ? ` stroke-dasharray="${dash.map(trim).join(" ")}"` : ""
        }${dash[0] === 0 ? ' stroke-linecap="round"' : ""}`
      : "";
    return `<path d="${pathData(path)}" fill="${fill ?? "none"}"${stroke}/>`;
  }
  const { line, at, align, size, ink, turn } = mark;
  // Anchored where it is aligned: a program with another font still centers it.
  const [anchor, x] =
    align === "left"
      ? ["", at.x]
      : align === "right"
        ? [' text-anchor="end"', at.x + line.width]
        : [' text-anchor="middle"', at.x + line.width / 2];
  const pieces = line.pieces.map(({ text, face, style }) => ({
    text: escaped(text),
    font: fontAttributes(face, style),
  }));
  const around = turn ? ` transform="rotate(${turn} ${trim(at.x)} ${trim(at.y)})"` : "";
  const place = `x="${trim(x)}" y="${trim(at.y)}" font-size="${trim(size)}" fill="${ink}"${anchor}${around} xml:space="preserve"`;
  const [only] = pieces;
  return pieces.length === 1
    ? `<text ${place} ${only!.font}>${only!.text}</text>`
    : `<text ${place}>${pieces.map(({ text, font }) => `<tspan ${font}>${text}</tspan>`).join("")}</text>`;
}

export const base64 = (bytes: Uint8Array): string => {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000)
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
};

/** The fonts of some marks, with only the letters they use. */
async function fontRules(marks: readonly Mark[]): Promise<string> {
  const rules = await Promise.all(
    fontsIn(marks).map(async ({ face, style, codes }) => {
      const { bytes } = subset(await loadFont(face, style), codes);
      return `@font-face{font-family:"${familyOf(face)}";font-weight:${isBold(style) ? 600 : 400};font-style:${isItalic(style) ? "italic" : "normal"};src:url(data:font/ttf;base64,${base64(bytes)})}`;
    }),
  );
  return rules.join("");
}

async function svgOf(
  { box, marks }: Scene,
  rules: string,
  source: string | null,
): Promise<string> {
  const shown = await shownIn(marks);
  for (const [mark, { src }] of shown)
    // The pixels are in the picture already: the drawing only says where.
    if (mark.is === "picture" && src === mark.picture.src)
      source =
        source?.replace(`"src":"${src}"`, `"src":"#${pixelsId(mark.id)}"`) ?? null;
  const { x, y, width, height } = box;
  const inside = source === null ? "" : ` data-figure='${inSingle(source)}'`;
  const style = marks.some(({ is }) => is === "text")
    ? `<style>text{font-kerning:none;font-variant-ligatures:none}${rules}</style>`
    : "";
  const links = shown.size ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${links} width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}"${inside}>${style}${marks.map((mark) => written(mark, shown)).join("")}</svg>\n`;
}

/**
 * A diagram's file: its picture in light colors, with its fonts and the drawing inside. Without
 * `source` it is only the picture.
 */
export async function toSvg(drawing: Drawing, { source = true } = {}): Promise<string> {
  await readyFor(drawing);
  const scene = sceneOf(drawing);
  return svgOf(scene, await fontRules(scene.marks), source ? toJson(drawing) : null);
}

/** The drawing in a diagram's file; null when it holds none. */
export function drawingIn(svg: string): Drawing | null {
  const source = sourceOf(svg);
  return source === null ? null : fromJson(source);
}

/**
 * The picture of a file in the colors for a dark page, with the fonts the file has. Null when we
 * can't read the drawing in it: then the picture has only the colors it was saved with.
 */
export async function inDark(svg: string): Promise<string | null> {
  let drawing: Drawing | null;
  try {
    drawing = drawingIn(svg);
  } catch {
    return null;
  }
  if (!drawing) return null;
  await readyFor(drawing);
  const rules = [...svg.matchAll(/@font-face\{[^{}]*\}/g)]
    .map(([rule]) => rule)
    .join("");
  return svgOf(sceneOf(drawing, true), rules, null);
}
