import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  newDoc,
  readAssets,
  readPages,
  writeDocPage,
  type AssetRef,
} from "@scholarkit/editor/lib/project-doc";
import {
  connectToServer,
  type Connect,
  type Connection,
} from "@scholarkit/editor/lib/sync";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import * as Y from "yjs";

/**
 * A binder's document, open through the same live sync Binder and Cursive use: what Rapport
 * changes in a transcript is in the binder at once, on every device.
 */
export class OpenBinder {
  readonly doc: Y.Doc = newDoc();
  private connection: Connection | null = null;
  private listeners = new Set<() => void>();
  private version = 0;
  state: "opening" | "open" | "failed" = "opening";
  problem: string | null = null;
  private closed = false;

  constructor(
    readonly id: string,
    connect: Connect = connectToServer,
  ) {
    this.doc.on("update", () => this.changed());
    connect(id, this.doc).then(
      (connection) => {
        if (this.closed) {
          connection.close();
          return;
        }
        this.connection = connection;
        connection.onUnsynced(() => this.changed());
        this.state = "open";
        this.changed();
      },
      (error: unknown) => {
        this.state = "failed";
        this.problem = messageOf(error);
        this.changed();
      },
    );
  }

  private changed() {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  snapshot = () => this.version;

  /** A page's text, or null when the binder has no such page. */
  read(path: string): string | null {
    return readPages(this.doc)[path] ?? null;
  }

  /** A stored file of the binder, such as a recording, or null when it has none there. */
  asset(path: string): AssetRef | null {
    return readAssets(this.doc)[path] ?? null;
  }

  /**
   * The interview made from recording `id`: `itemPath` while it is there, else the item whose
   * transcript names the recording (`rapport: <id>`), as after a rename in Binder.
   */
  interviewOf(id: string, itemPath: string): string {
    const pages = readPages(this.doc);
    if (itemPath in pages) return itemPath;
    for (const [path, source] of Object.entries(pages)) {
      if (!path.endsWith(".transcript.md")) continue;
      const named = /^rapport:[ \t]*(.+?)[ \t]*$/m.exec(frontMatterOf(source));
      const item = `${path.slice(0, -".transcript.md".length)}.md`;
      if (named?.[1] === id && item in pages) return item;
    }
    return itemPath;
  }

  write(path: string, source: string) {
    writeDocPage(this.doc, path, source);
  }

  /** Every page of the binder: path → its text. */
  pages(): Record<string, string> {
    return readPages(this.doc);
  }

  /**
   * Writes several pages as one change. What it gives back takes just that change back, and keeps
   * what was typed since, here or on another device.
   */
  writeAll(pages: Record<string, string>): () => void {
    const change = {};
    const manager = new Y.UndoManager(this.doc, { trackedOrigins: new Set([change]) });
    this.doc.transact(() => {
      for (const [path, source] of Object.entries(pages)) this.write(path, source);
    }, change);
    return () => manager.undo();
  }

  /** Whether every change has reached the server. */
  saved(): boolean {
    return (this.connection?.unsynced() ?? 0) === 0;
  }

  close() {
    this.closed = true;
    this.connection?.close();
    this.doc.destroy();
  }
}

/** The front matter of a page, between its `---` lines; empty when it has none. */
export function frontMatterOf(source: string): string {
  return /^---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? "";
}

/** A text property of a page, unquoted; empty when it has none. */
export function propertyOf(source: string, key: string): string {
  const found = new RegExp(`^${key}:[ \\t]*(.*?)[ \\t]*$`, "m").exec(
    frontMatterOf(source),
  );
  const value = found?.[1] ?? "";
  return /^".*"$|^'.*'$/.test(value) ? value.slice(1, -1) : value;
}

// A binder closes a moment after its screen goes, so a screen that comes straight back (as React
// does in development) keeps the connection.
const closing = new WeakMap<OpenBinder, ReturnType<typeof setTimeout>>();

/**
 * A binder open while the screen shows it, and its page at `path`, kept up to date. `path` can
 * be found in the binder once it is open.
 */
export function useBinderPage(
  binderId: string,
  path: string | ((binder: OpenBinder) => string),
  /** How the binder opens: the session's live sync, or the phone's own (Mobile.tsx). */
  connect: Connect = connectToServer,
) {
  const binder = useMemo(() => new OpenBinder(binderId, connect), [binderId, connect]);
  useEffect(() => {
    clearTimeout(closing.get(binder));
    return () => {
      closing.set(
        binder,
        setTimeout(() => binder.close(), 1_000),
      );
    };
  }, [binder]);
  useSyncExternalStore(binder.subscribe, binder.snapshot);
  const [, rerender] = useState(0);
  useEffect(() => {
    // Saved or not changes without a document update: look again now and then while it waits.
    const timer = setInterval(() => !binder.saved() && rerender((n) => n + 1), 1_000);
    return () => clearInterval(timer);
  }, [binder]);
  const at = typeof path === "string" ? path : path(binder);
  return {
    binder,
    path: at,
    state: binder.state,
    problem: binder.problem,
    source: binder.state === "open" ? binder.read(at) : null,
    saved: binder.saved(),
    write: (source: string) => binder.write(at, source),
  };
}
