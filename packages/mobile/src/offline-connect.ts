import * as Y from "yjs";
import type { Connect, Connection, Presence } from "@scholarkit/editor/lib/sync";
import { t } from "@scholarkit/i18n";
import type { DocCache } from "./offline-store";
import { toast } from "./toast";

/**
 * A project's document on the phone, for an app whose store takes a `Connect` (Binder's and
 * Cursive's server stores): the document opens from the phone's copy, every change lands in the
 * copy first, and while the phone is online the live connection keeps it in step with the server.
 * The connection it hands back counts a change as saved once the copy has it.
 */
export interface OfflineConnection extends Connection {
  /** Whether the live connection to the server is up. */
  online(): boolean;
  /** Called when the connection comes up or goes down. Returns a function that stops it. */
  onOnline(listener: () => void): () => void;
  /** Tries the server again now, such as when a push says something changed there. */
  wake(): void;
}

export interface OfflineOptions {
  /** How long after a failed connection it tries again. */
  retryMs?: number;
  /** How long after a change the copy is written. */
  saveMs?: number;
  /** Why a project never opened on this phone doesn't open offline, in the app's words. */
  firstOpen?: string;
  /** Called when the copy couldn't be written, once until a write works again. */
  onUnsaved?: () => void;
}

/** The origin of updates read from the phone's copy, which need no writing back. */
const CACHE = "cache";

/** The open documents of each cache, so signing out can write their last changes and close them. */
const open = new WeakMap<
  DocCache,
  Set<{ flush(): Promise<void>; close(): Promise<void> }>
>();

/** Writes the changes of every open document to its copy now. */
export const flushCopies = async (cache: DocCache): Promise<void> => {
  await Promise.all([...(open.get(cache) ?? [])].map((one) => one.flush()));
};

/** Closes every open document of the cache; once done, none writes its copy again. */
export const closeCopies = async (cache: DocCache): Promise<void> => {
  await Promise.all([...(open.get(cache) ?? [])].map((one) => one.close()));
};

export function openOffline(
  id: string,
  doc: Y.Doc,
  connect: Connect,
  cache: DocCache,
  {
    retryMs = 15_000,
    saveMs = 300,
    firstOpen = t("Connect to the internet to open this for the first time."),
    onUnsaved = () =>
      toast(
        t("Your changes aren't saved on this phone. Check that it has storage left."),
        { failed: true },
      ),
  }: OfflineOptions = {},
): Promise<OfflineConnection> {
  const savedListeners = new Set<() => void>();
  const onlineListeners = new Set<() => void>();
  const presenceListeners = new Set<() => void>();
  let live: Connection | null = null;
  let connecting = false;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> = Promise.resolve();
  let unwritten = false;
  // The last write of the copy failed: said once, and the change doesn't count as saved.
  let failed = false;

  const tellSaved = () => savedListeners.forEach((listener) => listener());
  const tellOnline = () => {
    onlineListeners.forEach((listener) => listener());
    presenceListeners.forEach((listener) => listener());
  };

  /** Writes the copy now: the whole document, so one read brings it back. */
  const write = () => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    const state = Y.encodeStateAsUpdate(doc);
    writing = writing
      .then(() => cache.set(id, state))
      .then(
        () => true,
        () => false,
      )
      .then((written) => {
        if (!written && !failed && !closed) onUnsaved();
        failed = !written;
        // A newer change waits for its own write.
        if (saveTimer !== undefined) return;
        unwritten = !written;
        tellSaved();
      });
    return writing;
  };

  const onUpdate = (_update: Uint8Array, origin: unknown) => {
    if (origin === CACHE) return;
    unwritten = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void write(), saveMs);
    tellSaved();
  };

  const online = () => live !== null && (live.presence?.connected?.() ?? true);

  /** Opens the live connection; until it is up, tries again now and then. */
  const goOnline = async (): Promise<void> => {
    if (closed || live || connecting) return;
    connecting = true;
    clearTimeout(retry);
    try {
      const up = await connect(id, doc);
      if (closed) {
        up.close();
        return;
      }
      live = up;
      up.presence?.onChange(tellOnline);
      tellOnline();
    } catch (error) {
      if (!closed) retry = setTimeout(() => void goOnline(), retryMs);
      throw error;
    } finally {
      connecting = false;
    }
  };

  /** Closes it, writing the last changes first. */
  const close = (): Promise<void> => {
    if (closed) return writing;
    closed = true;
    clearTimeout(retry);
    doc.off("update", onUpdate);
    if (typeof window !== "undefined") window.removeEventListener("online", whenOnline);
    if (unwritten) void write();
    return writing.finally(() => {
      opened.delete(self);
      live?.close();
      live = null;
    });
  };
  const self = { flush: () => (unwritten ? write() : writing), close };
  const opened = open.get(cache) ?? new Set();
  open.set(cache, opened.add(self));

  const whenOnline = () => void goOnline().catch(() => {});

  // Others on the project, through the live connection while there is one.
  const presence: Presence = {
    set: (state) => live?.presence?.set(state),
    others: () => live?.presence?.others() ?? [],
    connected: online,
    onChange: (listener) => {
      presenceListeners.add(listener);
      return () => presenceListeners.delete(listener);
    },
  };

  const connection: OfflineConnection = {
    // Saved once the copy on the phone has it: the server gets it when it can.
    unsynced: () => (unwritten ? 1 : 0),
    onUnsynced: (listener) => void savedListeners.add(listener),
    onAuthenticated: (listener) => live?.onAuthenticated?.(listener),
    onLost: (listener) => live?.onLost?.(listener),
    presence,
    online,
    onOnline: (listener) => {
      onlineListeners.add(listener);
      return () => onlineListeners.delete(listener);
    },
    wake: whenOnline,
    close: () => void close(),
  };

  return (async () => {
    const kept = await cache.get(id);
    if (closed) return connection;
    doc.on("update", onUpdate);
    if (typeof window !== "undefined") window.addEventListener("online", whenOnline);
    if (kept) {
      Y.applyUpdate(doc, kept, CACHE);
      whenOnline();
    } else {
      // Never opened on this phone: the first time needs the server.
      try {
        await goOnline();
      } catch {
        connection.close();
        throw new Error(firstOpen);
      }
      // Not when it closed meanwhile, by signing out.
      if (!closed) await write();
    }
    return connection;
  })();
}

/** A `Connect` that opens each project from the phone's copy first (see `openOffline`). */
export const offlineConnect =
  (connect: Connect, cache: DocCache, options?: OfflineOptions) =>
  (id: string, doc: Y.Doc): Promise<OfflineConnection> =>
    openOffline(id, doc, connect, cache, options);
