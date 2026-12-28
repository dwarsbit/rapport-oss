import type { WebHost } from "./addresses";

/**
 * The work that people save from a small app in their projects: a picture that holds what it was
 * made from, so it opens in that app again. The ending of its name says which app.
 */
export interface WorkApp {
  host: WebHost;
  name: string;
  ending: string;
}

const WORK_APPS: readonly WorkApp[] = [
  { host: "automata", name: "Automata", ending: ".automata.svg" },
  { host: "figure", name: "Figure", ending: ".figure.svg" },
  { host: "logic", name: "Logic", ending: ".logic.svg" },
];

/** The small app a file was made in, by its name; null for every other file. */
export const madeIn = (file: string): WorkApp | null =>
  WORK_APPS.find(({ ending }) => file.toLowerCase().endsWith(ending)) ?? null;

/**
 * The page that opens a file of a project in the small app it was made in, for `pageAddress`:
 * /automata/?project=…&file=…. Null for a file made elsewhere.
 */
export function workPage(project: string, file: string): string | null {
  const app = madeIn(file);
  if (!app) return null;
  return `/${app.host}/?project=${encodeURIComponent(project)}&file=${encodeURIComponent(file)}`;
}

/** The root's opening tag. Values are quoted, and may hold a `>`. */
const ROOT = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/;
/** Where Automata, Figure and Logic keep the work a picture was made from. */
const WORK = /\sdata-(?:automata|figure|logic|part)=(?:"[^"]*"|'[^']*')/g;

/** The formulas inside a plot made with Formula, the table inside a chart, and the drawing of a molecule. */
const SHEET =
  /<metadata>(?:formula-sheet|scholarkit-chart|scholarkit-molecule):[^<]*<\/metadata>\n?/g;

/**
 * The picture alone, for readers of what is exported: without the work it was made from, which
 * can hold more than the picture shows, such as the answers to an exercise. (The server does the
 * same for a published site, in apps/api/src/sites/pictures.ts.)
 */
export const withoutWork = (svg: string): string =>
  svg.replace(ROOT, (root) => root.replace(WORK, "")).replace(SHEET, "");

/** The colors Automata and Logic draw in, with the ones for a dark page. */
const IN_DARK: Record<string, string> = {
  "#ffffff": "none",
  "#111111": "#ece9ee",
  "#6b6470": "#aaa3b0",
  "#eaf2f6": "#21323b",
  "#fbeaec": "#43262c",
};

/** The colors Molecule draws in, with those of its own dark mode (molecule.css). */
const MOLECULE_IN_DARK: Record<string, string> = {
  "#fff": "none",
  "#ffffff": "none",
  "#111111": "#ece9ee",
  "#44403c": "#aaa3b0",
  "#214fa8": "#b0cbfc",
  "#c4311f": "#ff8e7c",
  "#2b57c9": "#8fb0ff",
  "#8f6a00": "#e3c04a",
  "#b4530a": "#f0a35e",
  "#1e7f3c": "#6fd08c",
  "#8a3b1c": "#e7a184",
  "#6d3a9c": "#c79bee",
};

/**
 * A picture made in Automata, Logic or Molecule, in light lines and without its white paper; null
 * for any other. (Figure's have more colors, which `@scholarkit/diagrams` changes.)
 */
export function workInDark(svg: string): string | null {
  const root = ROOT.exec(svg)?.[0];
  if (!root) return null;
  const colors = /\sdata-(?:automata|logic)=/.test(root)
    ? IN_DARK
    : svg.includes("<metadata>scholarkit-molecule:")
      ? MOLECULE_IN_DARK
      : null;
  return (
    colors &&
    svg.replace(
      /\b(fill|stroke)="(#[\da-f]{3,6})"/gi,
      (whole, what: string, color: string) => {
        const other = colors[color.toLowerCase()];
        return other ? `${what}="${other}"` : whole;
      },
    )
  );
}
