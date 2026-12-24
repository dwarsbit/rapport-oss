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
/** Where Automata (`data-automata`) and Figure (`data-figure`) keep the work a picture was made from. */
const WORK = /\sdata-(?:automata|figure)=(?:"[^"]*"|'[^']*')/g;

/**
 * The picture alone, for readers of what is exported: without the work it was made from, which
 * can hold more than the picture shows, such as the answers to an exercise. (The server does the
 * same for a published site, in apps/api/src/sites/pictures.ts.)
 */
export const withoutWork = (svg: string): string =>
  svg.replace(ROOT, (root) => root.replace(WORK, ""));
