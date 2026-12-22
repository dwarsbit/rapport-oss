import { useSyncExternalStore } from "react";
import type { LookedUpWork } from "./lookup";
import {
  emptyReference,
  suggestKey,
  type BinderLink,
  type Reference,
} from "./reference";

/**
 * Citing from binders: the works in the binders of the Scholarkit
 * account, its own and those shared with it, are a source next to
 * Zotero and BibTeX files. The server reads the binders (GET
 * /api/binders/works and POST /api/binders/works/check, in
 * apps/api/src/binders.ts); each app hands its server to
 * setBinderSource once someone is signed in.
 *
 * Settings can leave all binders out, or some of them. That choice
 * lives in this app's storage, like the other sources.
 */

/** A binder to cite from (`citableBinder` in @scholarkit/contracts). */
export interface CitableBinder {
  id: string;
  name: string;
  owner: { id: string; name: string };
  shared: boolean;
  /** How many sources it holds. */
  works: number;
}

/** A passage highlighted in a work: `514a`, and how it starts. */
export interface BinderPassage {
  ref: string;
  text: string;
}

/** A work in a binder (`binderWork` in @scholarkit/contracts). */
export type BinderWork = LookedUpWork & {
  binder: string;
  binderName: string;
  item: string;
  path: string;
  version: string;
  /** How far the reader is with it in Binder; older servers leave it out. */
  status?: "inbox" | "to-read" | "reading" | "processed" | "set-aside";
  /** The passages highlighted in it, for a work with numbers of its own. */
  passages?: BinderPassage[];
};

/** A cited work as its binder has it now (`binderWorksCheckResponse`). */
export interface BinderCheck {
  binder: string;
  item: string;
  state: "found" | "missing";
  work?: BinderWork;
}

export interface BinderSource {
  binders(): Promise<CitableBinder[]>;
  /** The works that match the words; in the binders named, or in all. */
  search(q: string, binders?: string[]): Promise<BinderWork[]>;
  check(
    works: { binder: string; item: string; path?: string; doi?: string }[],
  ): Promise<BinderCheck[]>;
  /** Opens the item in Binder, at a passage when one is given. */
  open(link: BinderLink, passage?: string): void;
}

let source: BinderSource | null = null;

/** Where binders are read: the app's Scholarkit server. Without it, nothing is cited from binders. */
export function setBinderSource(next: BinderSource | null) {
  source = next;
  emit();
}

/** The app's way to its binders, when someone is signed in. */
export const binderSource = () => source;

// ---------- Settings ----------

const STORAGE = "scholarkit.binders";

/** Whether citing searches binders, and the binders it leaves out. */
export interface BinderChoice {
  on: boolean;
  off: string[];
}

function readChoice(): BinderChoice {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? "null");
    if (typeof value !== "object" || value === null) return { on: true, off: [] };
    const data = value as Partial<BinderChoice>;
    return {
      on: data.on !== false,
      off: Array.isArray(data.off)
        ? data.off.filter((id): id is string => typeof id === "string")
        : [],
    };
  } catch {
    return { on: true, off: [] };
  }
}

let choice: BinderChoice | null = null;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((listener) => listener());
}

export const binderChoice = (): BinderChoice => (choice ??= readChoice());

export function setBinderChoice(next: BinderChoice): void {
  choice = { on: next.on, off: [...new Set(next.off)] };
  try {
    localStorage.setItem(STORAGE, JSON.stringify(choice));
  } catch {
    // Storage is full or off: the choice lasts until the app closes.
  }
  emit();
}

/** Turns one binder on or off for citing. */
export function setBinderOn(id: string, on: boolean): void {
  const current = binderChoice();
  setBinderChoice({
    on: current.on,
    off: on ? current.off.filter((other) => other !== id) : [...current.off, id],
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The choice, kept up to date. */
export const useBinderChoice = (): BinderChoice =>
  useSyncExternalStore(subscribe, binderChoice);

/** Whether a way to the binders is set, kept up to date. */
export const useBinderSource = (): BinderSource | null =>
  useSyncExternalStore(subscribe, binderSource);

/**
 * Finds works in the binders Settings leaves on. Empty when binders
 * are off or nobody is signed in.
 */
export async function searchBinders(q: string): Promise<BinderWork[]> {
  const current = binderChoice();
  if (!source || !current.on || !q.trim()) return [];
  if (!current.off.length) return source.search(q);
  const binders = (await source.binders())
    .map((binder) => binder.id)
    .filter((id) => !current.off.includes(id));
  return binders.length ? source.search(q, binders) : [];
}

// ---------- References ----------

/** The link a reference keeps to the work in its binder. */
export const binderLink = (work: BinderWork): BinderLink => ({
  id: work.binder,
  name: work.binderName,
  item: work.item,
  path: work.path,
  version: work.version,
});

/** A binder's work as a reference, with a key no other reference has, or with `key`. */
export function binderReference(
  work: BinderWork,
  taken: Iterable<string>,
  key?: string,
): Reference {
  const ref: Reference = {
    ...emptyReference(""),
    type: work.type,
    author: work.author,
    editor: work.editor,
    title: work.title,
    year: work.year,
    container: work.container,
    publisher: work.publisher,
    place: work.place,
    volume: work.volume,
    issue: work.issue,
    pages: work.pages,
    doi: work.doi,
    url: work.url,
    numbering: work.numbering ?? "",
    shorthand: work.shorthand ?? "",
    binder: binderLink(work),
  };
  ref.key = key ?? suggestKey(ref, taken);
  return ref;
}

// ---------- The account ----------

/** The server calls a binder source makes: an AccountServer has them. */
export interface BinderServer {
  citableBinders(): Promise<CitableBinder[]>;
  searchBinderWorks(q: string, binders?: string[]): Promise<BinderWork[]>;
  checkBinderWorks(
    works: { binder: string; item: string; path?: string; doi?: string }[],
  ): Promise<BinderCheck[]>;
}

/**
 * Where Binder in the browser shows an item: its binder's page, with the item. The path names
 * the page; the app places it on Binder's host (`pageAddress` in `@scholarkit/account-menu`).
 */
export const binderItemAddress = (link: BinderLink, passage = ""): string =>
  `/binder/projects/${encodeURIComponent(link.id)}${
    link.path
      ? `?${new URLSearchParams({
          item: link.path,
          ...(passage ? { ref: passage } : {}),
        }).toString()}`
      : ""
  }`;

/** How long the list of binders answers again without asking: Settings and searches share it. */
const BINDERS_FRESH_MS = 30_000;

/**
 * The binders of the account the server is signed in to. `openPage` opens one of the pages
 * named by its path, `/binder/projects/…`, in the browser, on the host that serves it.
 */
export function accountBinderSource(
  server: BinderServer,
  openPage: (path: string) => void,
): BinderSource {
  let listed: { at: number; binders: Promise<CitableBinder[]> } | null = null;
  return {
    binders() {
      if (!listed || Date.now() - listed.at > BINDERS_FRESH_MS) {
        const binders = server.citableBinders();
        listed = { at: Date.now(), binders };
        binders.catch(() => {
          listed = null;
        });
      }
      return listed.binders;
    },
    search: (q, binders) => server.searchBinderWorks(q, binders),
    check: (works) => server.checkBinderWorks(works),
    open: (link, passage) => openPage(binderItemAddress(link, passage)),
  };
}
