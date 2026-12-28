// Work of the small apps in a project: an automaton, a diagram, a proof, a sheet, a chart or a molecule, saved from its own app into a
// project of Cursive, Polemic or Binder and opened from there again (apps/api/src/project-files.ts).

import { z } from "zod";

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const path = z.string().min(1).max(1000);

/** What is saved, each from its own app. */
export const projectWorkKind = z.enum([
  "automata",
  "diagram",
  "logic",
  "formula",
  "chart",
  "molecule",
]);
export type ProjectWorkKind = z.infer<typeof projectWorkKind>;

/** The apps whose projects take work. */
export const workApp = z.enum(["cursive", "polemic", "binder"]);
export type WorkApp = z.infer<typeof workApp>;

/**
 * How the files of each kind end. The first file of a save is the one that opens again: in
 * Cursive and Binder the picture, which holds the work it was made from; in Polemic the picture
 * or the LaTeX code, whichever is there. The others go with it under the same name.
 */
export const WORK_ENDINGS: Record<
  ProjectWorkKind,
  Record<WorkApp, readonly string[]>
> = {
  automata: {
    cursive: [".automata.svg"],
    polemic: [".tex", ".pdf"],
    binder: [".automata.svg"],
  },
  diagram: {
    cursive: [".figure.svg"],
    polemic: [".figure.svg", ".pdf"],
    binder: [".figure.svg"],
  },
  logic: {
    cursive: [".logic.svg"],
    polemic: [".tex", ".pdf"],
    binder: [".logic.svg"],
  },
  formula: {
    cursive: [".formula.svg"],
    polemic: [".tex"],
    binder: [".formula.svg"],
  },
  chart: {
    cursive: [".chart.svg"],
    polemic: [".chart.svg", ".pdf"],
    binder: [".chart.svg"],
  },
  molecule: {
    cursive: [".molecule.svg"],
    polemic: [".tex"],
    binder: [".molecule.svg"],
  },
};

/** The first line of LaTeX code that opens again, before the work's name. */
export const WORK_CODE_LINE: Record<ProjectWorkKind, string> = {
  automata: "% Made in Automata: ",
  diagram: "% Made in Figure: ",
  logic: "% Made in Logic: ",
  formula: "% Made in Formula: ",
  chart: "% Made in Chart: ",
  molecule: "% Made in Molecule: ",
};

/** The text a save may hold, in characters. */
export const WORK_MAX_TEXT = 1_000_000;

/** A picture or PDF is uploaded first (PUT /api/projects/:id/assets/:hash); code comes along. */
export const workFile = z.union([
  z.object({ ending: z.string().max(20), hash }),
  /** `{{stem}}` in the text becomes the file's path without its ending. */
  z.object({ ending: z.string().max(20), text: z.string().max(WORK_MAX_TEXT) }),
]);
export type WorkFile = z.infer<typeof workFile>;

/** POST /api/project-files/:id: saves work in a project. */
export const saveWorkRequest = z.object({
  kind: projectWorkKind,
  /** The work's name: the files, a new page and a new item are called after it. */
  name: z.string().trim().min(1).max(200),
  files: z.array(workFile).min(1).max(2),
  /** In Cursive, where new work goes: at the end of a page, or on a new one named after it. */
  page: z
    .union([z.object({ id: z.string().min(1).max(200) }), z.literal("new")])
    .optional(),
  /** Saves over the work at `path`, as long as it is still `version`; without one, always. */
  replaces: z.object({ path, version: hash.optional() }).optional(),
});
export type SaveWorkRequest = z.infer<typeof saveWorkRequest>;

/** A project as the small apps show it. */
export const workProject = z.object({ id: z.string(), name: z.string(), app: workApp });
export type WorkProject = z.infer<typeof workProject>;

/** Work in a project: `version` is the SHA-256 of the file at `path`. */
export const savedWork = z.object({
  project: workProject,
  path: z.string(),
  name: z.string(),
  version: hash,
});
export type SavedWork = z.infer<typeof savedWork>;

/** The answer to a save, with the page or the item that new work landed on. */
export const saveWorkResponse = savedWork.extend({
  page: z.object({ path: z.string(), title: z.string() }).optional(),
  item: z.object({ path: z.string(), title: z.string() }).optional(),
});
export type SaveWorkResponse = z.infer<typeof saveWorkResponse>;

/** GET /api/project-files?kind=…: the work of a kind in the projects the caller can edit. */
export const workQuery = z.object({ kind: projectWorkKind });
export const workListResponse = z.object({
  /** In the order of their projects, the one changed last first. */
  files: z.array(savedWork.extend({ projectUpdatedAt: z.iso.datetime() })),
});
export type WorkListResponse = z.infer<typeof workListResponse>;

/** GET /api/project-files/:id?kind=…&path=…: one file, to open. */
export const openWorkQuery = z.object({ kind: projectWorkKind, path });
export const openWorkResponse = savedWork.extend({
  /** The picture, or the LaTeX code, with the work in it. */
  text: z.string(),
  /** Whether the caller can save over it. */
  writable: z.boolean(),
});
export type OpenWorkResponse = z.infer<typeof openWorkResponse>;

/** GET /api/project-files/:id/pages: a Cursive project's pages, in the order Cursive shows them. */
export const workPagesResponse = z.object({
  pages: z.array(
    z.object({ id: z.string(), title: z.string(), depth: z.number().int() }),
  ),
});
export type WorkPagesResponse = z.infer<typeof workPagesResponse>;
