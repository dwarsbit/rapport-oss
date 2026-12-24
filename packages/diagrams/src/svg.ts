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
  const json = (found[1] ?? found[2] ?? "").replace(
    /&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w+));/gi,
    (whole, hex?: string, number?: string, name?: string) => {
      if (name) return NAMED[name] ?? whole;
      const code = hex ? parseInt(hex, 16) : Number(number);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    },
  );
  // In a text, a quote has a backslash before it: this is always a field.
  return json.replace(/"src":"#([\w-]+)"/g, (whole, id: string) => {
    const src = pixelsAt(svg, id);
    return src ? `"src":"${src}"` : whole;
  });
}

/** What a picture's element is called in the file, by the id of its item. */
export const pixelsId = (id: string): string => `picture-${id}`;

/** The pixels of a picture in the file: a drawing that shows all of one doesn't hold them twice. */
function pixelsAt(svg: string, id: string): string | null {
  const at = new RegExp(`\\sid=["']${id}["']`).exec(svg)?.index;
  if (at === undefined) return null;
  const tag = svg.slice(svg.lastIndexOf("<", at), svg.indexOf(">", at));
  return (
    /\shref=["'](data:[^"']*)["']|\sxlink:href=["'](data:[^"']*)["']/
      .exec(tag)
      ?.slice(1)
      .find(Boolean) ?? null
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
