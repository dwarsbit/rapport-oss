/**
 * What the apps do with a diagram's file, `name.figure.svg`: a picture (SVG) any program shows,
 * with the drawing it was made from in the `data-figure` attribute of its root (docs/format.md).
 * All of it is text work, for the browser, the phone and Node.
 */

export const ENDING = ".figure.svg";

/** Whether a file is a diagram, by its name. */
export const isDiagramPath = (path: string): boolean => /\.figure\.svg$/i.test(path);

/** "Study design" for `attachments/Study design.figure.svg`. */
export const diagramName = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1).replace(/\.figure\.svg$/i, "");

/** The root's opening tag. Values are quoted, and may hold a `>`. */
export const ROOT = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/;
const SOURCE = /\sdata-figure=(?:"([^"]*)"|'([^']*)')/;

/** The picture without the drawing inside it: nobody can take it apart, or read what it hid. */
export function withoutSource(svg: string): string {
  return svg.replace(ROOT, (root) => root.replace(SOURCE, ""));
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** The drawing inside a picture, as JSON; null when there is none. */
export function sourceOf(svg: string): string | null {
  const found = SOURCE.exec(ROOT.exec(svg)?.[0] ?? "");
  if (!found) return null;
  return (found[1] ?? found[2] ?? "").replace(
    /&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi,
    (whole, hex?: string, number?: string, name?: string) => {
      if (name) return NAMED[name] ?? whole;
      const code = hex ? parseInt(hex, 16) : Number(number);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    },
  );
}

/** Whether a picture has the drawing it was made from inside. */
export const hasSource = (svg: string): boolean =>
  SOURCE.test(ROOT.exec(svg)?.[0] ?? "");

/** How large the picture is, in CSS pixels. */
export function diagramSize(svg: string): { width: number; height: number } | null {
  const root = ROOT.exec(svg)?.[0] ?? "";
  const side = (name: string) =>
    Number(new RegExp(`\\s${name}="([\\d.]+)(?:px)?"`).exec(root)?.[1]);
  const [width, height] = [side("width"), side("height")];
  return width > 0 && height > 0 ? { width, height } : null;
}
