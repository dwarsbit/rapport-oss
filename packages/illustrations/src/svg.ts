// A drawing as an SVG file, with fixed colors: for images that can't follow a theme, such as the
// pictures in emails.
import { DRAWINGS, HEIGHT, WIDTH, type IllustrationName, type Shape } from "./drawings";
import { paint, type Colors } from "./paint";

const attr = (k: string, v: string | number | undefined) =>
  v === undefined ? "" : ` ${k}="${v}"`;

function render(shapes: Shape[], c: Colors): string {
  return shapes
    .map((s) => {
      if (s.el === "g") return `<g${attr("transform", s.tf)}>${render(s.c, c)}</g>`;
      const { fill, stroke } = paint(s.k, c);
      const line = stroke
        ? `${attr("stroke", stroke)}${attr("stroke-width", s.sw ?? 3)} stroke-linecap="round" stroke-linejoin="round"${attr("stroke-dasharray", s.dash)}`
        : "";
      const paintAttrs = `${attr("fill", fill)}${line}${attr("transform", s.tf)}`;
      if (s.el === "path") return `<path d="${s.d}"${paintAttrs}/>`;
      if (s.el === "rect")
        return `<rect${attr("x", s.x)}${attr("y", s.y)}${attr("width", s.width)}${attr("height", s.height)}${attr("rx", s.rx)}${paintAttrs}/>`;
      return `<circle${attr("cx", s.cx)}${attr("cy", s.cy)}${attr("r", s.r)}${paintAttrs}/>`;
    })
    .join("");
}

/** Light and dark colors on the Scholarkit greys (Tailwind mist), for a given tint. */
export const LIGHT = { line: "#090B0C", paper: "#FFFFFF", grey: "#E3E7E8" } as const;
export const DARK = { line: "#F1F3F3", paper: "#090B0C", grey: "#394447" } as const;

export function illustrationSvg(
  name: IllustrationName,
  colors: Colors,
  width = WIDTH,
): string {
  const height = (width * HEIGHT) / WIDTH;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${width}" height="${height}">${render(DRAWINGS[name], colors)}</svg>`;
}
