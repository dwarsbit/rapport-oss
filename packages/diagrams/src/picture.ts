import { FAMILIES, type Face, type Style } from "./text";
import { familyOf, fontsIn, isBold, isItalic, loadFont } from "./fonts";
import { pathData } from "./geometry";
import { fromJson, toJson, type Drawing } from "./model";
import { sceneOf, type Mark, type Scene } from "./scene";
import { sourceOf } from "./svg";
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

function written(mark: Mark): string {
  if (mark.is === "path") {
    const { path, fill, line, width, dash } = mark;
    const stroke = line
      ? ` stroke="${line}" stroke-width="${trim(width)}" stroke-linejoin="round"${
          dash.length ? ` stroke-dasharray="${dash.map(trim).join(" ")}"` : ""
        }${dash[0] === 0 ? ' stroke-linecap="round"' : ""}`
      : "";
    return `<path d="${pathData(path)}" fill="${fill ?? "none"}"${stroke}/>`;
  }
  const { line, at, align, size, ink } = mark;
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
  const place = `x="${trim(x)}" y="${trim(at.y)}" font-size="${trim(size)}" fill="${ink}"${anchor} xml:space="preserve"`;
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

function svgOf({ box, marks }: Scene, rules: string, source: string | null): string {
  const { x, y, width, height } = box;
  const inside = source === null ? "" : ` data-figure='${inSingle(source)}'`;
  const style = marks.some(({ is }) => is === "text")
    ? `<style>text{font-kerning:none;font-variant-ligatures:none}${rules}</style>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}"${inside}>${style}${marks.map(written).join("")}</svg>\n`;
}

/**
 * A diagram's file: its picture in light colors, with its fonts and the drawing inside. Without
 * `source` it is only the picture.
 */
export async function toSvg(drawing: Drawing, { source = true } = {}): Promise<string> {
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
export function inDark(svg: string): string | null {
  let drawing: Drawing | null;
  try {
    drawing = drawingIn(svg);
  } catch {
    return null;
  }
  if (!drawing) return null;
  const rules = [...svg.matchAll(/@font-face\{[^{}]*\}/g)]
    .map(([rule]) => rule)
    .join("");
  return svgOf(sceneOf(drawing, true), rules, null);
}
