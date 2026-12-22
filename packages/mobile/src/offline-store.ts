import * as Y from "yjs";
import {
  LAYOUT,
  readPages,
  removeFromDoc,
  writeDocPage,
} from "@scholarkit/editor/lib/project-doc";
import type { Connect } from "@scholarkit/editor/lib/sync";
import { t } from "@scholarkit/i18n";
import {
  openOffline,
  type OfflineConnection,
  type OfflineOptions,
} from "./offline-connect";

/**
 * A project of the account on the phone: its document (Yjs), with a copy on the phone. The
 * project opens from the copy, without a connection, and every change lands in the copy first.
 * While the phone is online the document is kept in step with the server, which merges what the
 * phone changed offline with what changed elsewhere. Waypoint keeps its degrees this way; Cursive
 * and Binder will keep their projects the same way.
 */

/** A project's pages, as the apps' stores give them (Waypoint's `DegreeStore` is one). */
export interface PageStore {
  place: "account";
  load(): Promise<Record<string, string>>;
  subscribe(listener: (pages: Record<string, string>) => void): () => void;
  writePage(path: string, source: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Whether every change is in the phone's copy. */
  saved(): boolean;
  onSaved(listener: () => void): () => void;
  close(): void;
}

/** Where the phone keeps its copies: one document's state per degree. Tests keep them in memory. */
export interface DocCache {
  get(id: string): Promise<Uint8Array | null>;
  set(id: string, state: Uint8Array): Promise<void>;
  /** Forgets a project the account no longer has. */
  remove(id: string): Promise<void>;
  /** The projects with a copy. */
  ids(): Promise<string[]>;
  /** Removes every copy, when signing out. */
  clear(): Promise<void>;
}

/** A project on the phone, and whether the server can be reached for it. */
export interface OfflineStore extends PageStore {
  /** Whether the live connection to the server is up. */
  online(): boolean;
  /** Called when the connection comes up or goes down. Returns a function that stops it. */
  onOnline(listener: () => void): () => void;
  /** Connects now if it isn't: after a push said the project changed elsewhere. */
  wake(): void;
}

const LOCAL = "phone";

export function offlineStore(
  id: string,
  connect: Connect,
  cache: DocCache,
  options: OfflineOptions = {},
): OfflineStore {
  const doc = new Y.Doc();
  const listeners = new Set<(pages: Record<string, string>) => void>();
  const savedListeners = new Set<() => void>();
  const onlineListeners = new Set<() => void>();
  let connection: OfflineConnection | null = null;
  let closed = false;

  doc.on("update", (_update: Uint8Array, origin: unknown) => {
    if (origin === LOCAL || listeners.size === 0) return;
    const pages = readPages(doc);
    listeners.forEach((listener) => listener(pages));
  });

  const change = (work: () => void) => {
    doc.transact(work, LOCAL);
    return Promise.resolve();
  };

  return {
    place: "account",
    wake: () => connection?.wake(),
    load: async () => {
      const opened = await openOffline(id, doc, connect, cache, options);
      if (closed) {
        opened.close();
        throw new Error(t("It was closed before it opened."));
      }
      connection = opened;
      opened.onUnsynced(() => savedListeners.forEach((listener) => listener()));
      opened.onOnline(() => onlineListeners.forEach((listener) => listener()));
      // Up already, as on a first open, which waits for the server: nobody could hear it then.
      if (opened.online()) onlineListeners.forEach((listener) => listener());
      if (doc.getMap("meta").get("layout") === undefined)
        doc.transact(() => doc.getMap("meta").set("layout", LAYOUT), LOCAL);
      return readPages(doc);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    writePage: (path, source) => change(() => writeDocPage(doc, path, source)),
    remove: (path) => change(() => removeFromDoc(doc, path)),
    // Saved once the copy on the phone has it: the server gets it when it can.
    saved: () => (connection?.unsynced() ?? 0) === 0,
    onSaved: (listener) => {
      savedListeners.add(listener);
      return () => savedListeners.delete(listener);
    },
    online: () => connection?.online() ?? false,
    onOnline: (listener) => {
      onlineListeners.add(listener);
      return () => onlineListeners.delete(listener);
    },
    close: () => {
      closed = true;
      connection?.close();
    },
  };
}

/** The phone's copies, in the web view's IndexedDB. */
export function indexedDbCache(name: string, store = "projects"): DocCache {
  const STORE = store;
  let opened: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB"));
    }));
  const run = <T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> =>
    db().then(
      (database) =>
        new Promise<T>((resolve, reject) => {
          const request = work(database.transaction(STORE, mode).objectStore(STORE));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error ?? new Error("IndexedDB"));
        }),
    );
  return {
    get: async (id) => {
      const value = await run<unknown>("readonly", (store) => store.get(id));
      return value instanceof Uint8Array ? value : null;
    },
    set: async (id, state) => {
      await run("readwrite", (store) => store.put(state, id));
    },
    remove: async (id) => {
      await run("readwrite", (store) => store.delete(id));
    },
    ids: async () => (await run("readonly", (store) => store.getAllKeys())).map(String),
    clear: () => run("readwrite", (store) => store.clear()),
  };
}
