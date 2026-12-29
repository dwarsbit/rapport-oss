import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentType,
} from "react";
import { linkIndex, resolveRelative, type LinkIndex } from "./links";
import { parentOf } from "./paths";
import type { CellValue, DatabaseSettings, Entry, Field, FillValue } from "./database";
import type { NewEntry } from "./database-binder";
import type { SiteBelow } from "./sites-block";
import type { WritingChecks } from "@scholarkit/writing";
import type { WorkRequest } from "../editor/blocks";

/** A new database: from a template, empty, or from a CSV file's rows. */
export type DatabaseStart = { template: string } | { csv: string; name: string };

/**
 * What a database block needs from the app: the project's databases,
 * and how to change their settings and entries. Apps without
 * databases leave it out, and the block shows as code.
 */
export interface DatabaseHost {
  /** The project's databases, by title. */
  list: Array<{ path: string; title: string }>;
  /** The database a block names, by title or path. */
  find(source: string): string | null;
  /** How a block names the database at `path`. */
  nameFor(path: string): string;
  read(
    path: string,
  ): { title: string; settings: DatabaseSettings; entries: Entry[] } | null;
  setSettings(path: string, settings: DatabaseSettings): void;
  setValue(entry: string, field: Field, value: CellValue): void;
  rename(entry: string, title: string): void;
  /** Adds an entry to the database at `path`. Gives the entry's path. */
  addEntry(path: string, values: Record<string, CellValue>): string | null;
  /** Adds entries with their pages' text, such as works from a binder. */
  addEntries?(path: string, rows: NewEntry[]): string[];
  /** Asks before it deletes an entry. */
  remove(entry: string): void;
  open(path: string): void;
  importCsv?(path: string, csv: string): void;
  exportCsv?(path: string, csv: string, view: string): void;
  /** Makes a database next to the open page. Gives its path. */
  create(start: DatabaseStart): string | null;
  /** The works the project's pages keep, for a citation property: key and title. */
  citations?(): Array<{ key: string; label: string }>;
  /** Asks the assistant for an entry's value of a property, from its page: Fill column. */
  fill?: FillValue;
}

/**
 * What an argument map block can ask of the app. Every part is
 * optional: without them a source is typed as a link or a citation.
 */
export interface ArgumentHost {
  /**
   * Lets you pick the words a claim comes from, such as by selecting them in the
   * source. `label` is the claim's number, as "(3)"; `signal` aborts when you cancel.
   * Gives the link or citation to write, or null. Without it the map asks for one in a field.
   */
  pickSource?(claim: { label: string; signal: AbortSignal }): Promise<string | null>;
  /** What to do while the map waits for `pickSource`, as "Select the words in the text…". */
  pickHint?(label: string): string;
  /** Opens the words a source names. */
  openSource?(source: string): void;
  /** A source as its chip shows it, such as "Mill 1859, ch. 2". */
  sourceLabel?(source: string): string;
  /** Asks the assistant to check a map, given its Argdown. Absent without an assistant. */
  check?(argdown: string): void;
}

/** A picture that a dialog saved in the project. */
export interface MadePicture {
  path: string;
  name: string;
  /** What the test of a chart found, which goes under it. */
  sentence?: Sentence | null;
}

/** A sentence for a page, with the letters that go in italics apart. */
export type Sentence = ReadonlyArray<{ text: string; italic: boolean }>;

/**
 * How an app draws diagrams: pictures in the project that open again in the diagram editor.
 * Apps without it, and the phone apps, show a diagram as any other picture.
 */
export interface DiagramHost {
  /**
   * Opens the editor for a new diagram; with a `text`, the assistant starts by drawing that. Gives
   * its path and name once it is saved, null when not.
   */
  create(text?: string): Promise<MadePicture | null>;
  /** Opens the diagram at `path` in the editor. */
  edit(path: string): void;
  /** The first name of someone else who has the diagram open in the editor now. */
  editing(path: string): string | null;
}

/**
 * What an app can do with the math in a page: solve an equation, plot it and show the steps.
 * Apps without it, and the phone apps, show an equation's TeX only, and a plot as any picture.
 */
export interface FormulaHost {
  /** What stands under the TeX of an open equation. */
  Card: ComponentType<{
    tex: string;
    /** The equations and formulas before it in the page. What they define counts. */
    above: string[];
    /** Puts an answer into the page. */
    onAdd: (latex: string) => void;
    /** Puts the plot that was kept at `path` into the page. */
    onPlot: (path: string) => void;
    /** A dialog opens over the page. */
    onSheet?: () => void;
  }>;
  /** Opens the plot at `path` in the dialog. */
  edit(path: string): void;
  /** The first name of someone else who has the plot open in the dialog now. */
  editing(path: string): string | null;
}

/** A table or a database in a page, as rows of text. */
export interface PageTable {
  kind: "table" | "database";
  /** A table's caption, or a database's title with the view; empty for a table without one. */
  name: string;
  rows: string[][];
  /** Whether the first row holds the names of the columns. */
  header: boolean;
}

/**
 * How an app makes charts: pictures in the project that hold their table and open again in the
 * dialog of Chart. Apps without it, and the phone apps, show a chart as any other picture.
 */
export interface ChartHost {
  /** Opens the dialog, with this table or to choose one from the page. Null without a chart. */
  create(start: {
    table?: PageTable;
    tables?: PageTable[];
  }): Promise<MadePicture | null>;
  /** Opens the chart at `path` in the dialog. Null when nothing was kept. */
  edit(path: string): Promise<ChartEdit | null>;
  /** The first name of someone else who has the chart open in the dialog now. */
  editing(path: string): string | null;
  /** What to do about a chart whose table in the page changed since; null when it didn't. */
  changed(path: string, tables: PageTable[]): Promise<TableChange | null>;
}

/** What the test of a chart found before a change, and after it. Null without a test. */
export interface ChartEdit {
  before: Sentence | null;
  after: Sentence | null;
}

export interface TableChange {
  /** Whether the chart has a test, which is out of date too. */
  tested: boolean;
  /** Draws the chart again from the table as it is now. Null when that failed. */
  update(): Promise<ChartEdit | null>;
  /** Leaves the chart as it is, and doesn't ask again for this change. */
  keep(): Promise<void>;
}

/**
 * How an app draws molecules and reactions: pictures in the project that open again in the dialog
 * of Molecule. Apps without it, and the phone apps, show one as any other picture.
 */
export interface MoleculeHost {
  /** Opens the dialog, empty. Null when it closes without a drawing. */
  create(): Promise<MadePicture | null>;
  /** Opens the drawing at `path` in the dialog. */
  edit(path: string): void;
  /** The first name of someone else who has the drawing open in the dialog now. */
  editing(path: string): string | null;
}

/**
 * How an app finds a symbol for an equation, by its name or a drawing of it. The finder isn't in
 * this package, as its recognizer comes along with it: only the apps that show it carry that.
 */
export interface SymbolHost {
  Finder: ComponentType<{
    /** Writes a symbol in the equation. The caret goes `caret` characters into it. */
    onPick: (tex: string, caret: number) => void;
  }>;
}

/**
 * How an app makes automata, grammars, truth tables and proofs: pictures in the project that open
 * again in the same dialog. Apps without it offer the small app the picture was made in.
 */
export interface WorkHost {
  /** Opens the dialog for something new. Gives the pictures it saved, in order. */
  create(request: WorkRequest): Promise<MadePicture[]>;
  /** Whether the picture at `path` opens in the dialog. */
  opens(path: string): boolean;
  /** Opens the picture at `path`. Gives the new pictures made from it, which go under it. */
  edit(path: string): Promise<MadePicture[]>;
  /** The first name of someone else who has it open now. */
  editing(path: string): string | null;
}

/**
 * How an app knows the published sites below the project's own, for a landing page's Sites block.
 * Apps without published sites leave it out, and the block shows as code.
 */
export interface SitesHost {
  /** Reads them. Keep it the same function: a new one reads them again. */
  load(): Promise<SiteBelow[]>;
  /** What was read last, or null: for what can't wait, such as printing. */
  last(): SiteBelow[] | null;
  /** Whether the / menu has the block. */
  offered: boolean;
}

/**
 * What a page's blocks need from the project around it: the other
 * pages, to link to and open, and the project's files, to show.
 */
export interface Workspace {
  /** The project's pages with their titles, by title. */
  pages: Array<{ path: string; title: string }>;
  index: LinkIndex;
  /** The open page's path. */
  active: string | null;
  openPage(path: string): void;
  /** Makes a page with this title next to the open page, and opens it. */
  createPage(title: string): void;
  /** The project's other files: images and attachments, by path. */
  files: Set<string>;
  /** Counts the times files changed: a file can change and keep its path. */
  filesVersion: number;
  /** An address the window can show a project file at; null when it can't be read. */
  fileUrl(path: string): Promise<string | null>;
  /** Opens a project file in the app it belongs to, or saves it. */
  openFile(path: string): void;
  /** Adds files to the project, next to the open page's. Gives their paths. */
  addFiles(files: File[]): Promise<string[]>;
  /** Whether files can be added here. */
  canAddFiles: boolean;
  databases?: DatabaseHost;
  arguments?: ArgumentHost;
  diagrams?: DiagramHost;
  formula?: FormulaHost;
  charts?: ChartHost;
  molecules?: MoleculeHost;
  sites?: SitesHost;
  /** Keep it the same object: a new one starts the search over. */
  symbols?: SymbolHost;
  works?: WorkHost;
  /** Pages here can be lessons, so the slash menu offers the tutorial blocks. */
  lessons?: boolean;
  /**
   * Opens a picture in the small app it was made in, such as Automata. Missing where the project
   * isn't in the account, as that app reads it from there.
   */
  openWork?: (path: string) => void;
  /**
   * Checks spelling and grammar, with corrections in the right-click menu. Without it the
   * browser's or the phone's own check is on.
   */
  writing?: WritingChecks;
}

const empty: Workspace = {
  pages: [],
  index: linkIndex({}),
  active: null,
  openPage: () => {},
  createPage: () => {},
  files: new Set(),
  filesVersion: 0,
  fileUrl: async () => null,
  openFile: () => {},
  addFiles: async () => [],
  canAddFiles: false,
};

const WorkspaceContext = createContext<Workspace>(empty);
export const WorkspaceProvider = WorkspaceContext.Provider;
export const useWorkspace = () => useContext(WorkspaceContext);

/** The page whose blocks are drawn, where that isn't the open page: an export of other pages. */
const PagePathContext = createContext<string | null>(null);
export const PagePathProvider = PagePathContext.Provider;

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** A file address as the page writes it, as a path in the project. */
export function projectPathOf(src: string, page: string | null): string | null {
  if (!src || HAS_SCHEME.test(src) || src.startsWith("//")) return null;
  return resolveRelative(page ? parentOf(page) : "", src);
}

/**
 * Where the window finds an image or file the page names: a web
 * address as it is, a project file through the store. `undefined`
 * while it loads, null when there is nothing to show.
 */
export function useFileUrl(src: string): string | null | undefined {
  return useFile(src).url;
}

/** The file a page names, as `useFileUrl` finds it, with its path in the project. */
export function useFile(src: string): {
  path: string | null;
  url: string | null | undefined;
} {
  const { active, fileUrl, files, filesVersion } = useWorkspace();
  const page = useContext(PagePathContext) ?? active;
  const path = projectPathOf(src, page);
  const remote = !path && /^(?:https?:|data:image\/)/i.test(src) ? src : null;
  const known = path ? files.has(path) : false;
  const [found, setFound] = useState<{ key: string; url: string | null } | null>(null);
  const key = `${path}\n${known}\n${filesVersion}`;
  useEffect(() => {
    if (!path) return;
    let current = true;
    fileUrl(path).then(
      (url) => current && setFound({ key, url }),
      () => current && setFound({ key, url: null }),
    );
    return () => {
      current = false;
    };
  }, [path, key, fileUrl]);
  if (remote) return { path: null, url: remote };
  if (!path) return { path: null, url: null };
  return { path, url: found?.key === key ? found.url : undefined };
}
