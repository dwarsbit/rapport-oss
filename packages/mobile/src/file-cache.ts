/**
 * The files of a project kept on the phone (a binder's PDFs and EPUBs, a page's images), by the
 * hash of their bytes, so a file opened once opens again without a connection. Files a person
 * keeps on purpose ("Keep on this phone") stay longest; past the limit the files opened longest
 * ago go first.
 */

/** What the cache knows of a file without reading its bytes. */
export interface KeptFile {
  hash: string;
  size: number;
  /** When it was last opened, in milliseconds since 1970. */
  opened: number;
  /** Kept on purpose: cleared only after every other file. */
  keep: boolean;
}

/** Where the bytes live: IndexedDB in the app, memory in tests. */
export interface FileBackend {
  list(): Promise<KeptFile[]>;
  read(hash: string): Promise<ArrayBuffer | null>;
  write(file: KeptFile, bytes: ArrayBuffer): Promise<void>;
  mark(file: KeptFile): Promise<void>;
  remove(hash: string): Promise<void>;
}

export interface FileCache {
  /** The bytes, or null when the file isn't on the phone. Counts as opening it. */
  get(hash: string): Promise<ArrayBuffer | null>;
  /** Keeps the bytes, clearing older files past the limit. */
  put(hash: string, bytes: ArrayBuffer, options?: { keep?: boolean }): Promise<void>;
  /** Whether the file is on the phone. */
  has(hash: string): Promise<boolean>;
  /** Every file on the phone, without its bytes. */
  list(): Promise<KeptFile[]>;
  /** Marks a file kept on purpose, or not. */
  keep(hash: string, keep: boolean): Promise<void>;
  /** How many bytes are kept. */
  used(): Promise<number>;
  /** Clears every file. */
  clear(): Promise<void>;
  /**
   * The bytes from the phone, or else from `fetch`, kept for next time. A failed fetch gives
   * null and keeps nothing.
   */
  read(
    hash: string,
    fetch: () => Promise<ArrayBuffer | null>,
  ): Promise<ArrayBuffer | null>;
}

/** 2 GB, as the plan says; Settings shows how much of it is used. */
export const FILE_LIMIT = 2 * 1024 ** 3;

export function fileCache(
  backend: FileBackend,
  { limit = FILE_LIMIT, now = Date.now }: { limit?: number; now?: () => number } = {},
): FileCache {
  // One change at a time, so a clear-out never races a write.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };
  const find = async (hash: string) =>
    (await backend.list()).find((file) => file.hash === hash) ?? null;

  /** Clears the files opened longest ago, kept-on-purpose ones last, until all fit. */
  const fit = async () => {
    const files = await backend.list();
    let used = files.reduce((sum, file) => sum + file.size, 0);
    const order = [...files].sort(
      (a, b) => Number(a.keep) - Number(b.keep) || a.opened - b.opened,
    );
    for (const file of order) {
      if (used <= limit) break;
      await backend.remove(file.hash);
      used -= file.size;
    }
  };

  const cache: FileCache = {
    get: (hash) =>
      serial(async () => {
        const file = await find(hash);
        if (!file) return null;
        const bytes = await backend.read(hash);
        if (bytes) await backend.mark({ ...file, opened: now() });
        return bytes;
      }),
    put: (hash, bytes, options = {}) =>
      serial(async () => {
        const before = await find(hash);
        await backend.write(
          {
            hash,
            size: bytes.byteLength,
            opened: now(),
            keep: options.keep ?? before?.keep ?? false,
          },
          bytes,
        );
        await fit();
      }),
    has: async (hash) => (await find(hash)) !== null,
    list: () => backend.list(),
    keep: (hash, keep) =>
      serial(async () => {
        const file = await find(hash);
        if (file) await backend.mark({ ...file, keep });
      }),
    used: async () => (await backend.list()).reduce((sum, file) => sum + file.size, 0),
    clear: () =>
      serial(async () => {
        for (const file of await backend.list()) await backend.remove(file.hash);
      }),
    read: async (hash, fetch) => {
      const kept = await cache.get(hash);
      if (kept) return kept;
      const fetched = await fetch().catch(() => null);
      if (fetched) await cache.put(hash, fetched).catch(() => {});
      return fetched;
    },
  };
  return cache;
}

export function memoryFiles(): FileBackend {
  const files = new Map<string, { file: KeptFile; bytes: ArrayBuffer }>();
  return {
    list: async () => [...files.values()].map(({ file }) => file),
    read: async (hash) => files.get(hash)?.bytes ?? null,
    write: async (file, bytes) => void files.set(file.hash, { file, bytes }),
    mark: async (file) => {
      const found = files.get(file.hash);
      if (found) files.set(file.hash, { ...found, file });
    },
    remove: async (hash) => void files.delete(hash),
  };
}

/**
 * The files in the web view's IndexedDB: what is known of each file in one store and the bytes
 * in another, so listing them never reads gigabytes.
 */
export function indexedDbFiles(name: string): FileBackend {
  let opened: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("files", { keyPath: "hash" });
        request.result.createObjectStore("bytes");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB"));
    }));
  const run = <T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (transaction: IDBTransaction) => IDBRequest<T> | void,
  ): Promise<T> =>
    db().then(
      (database) =>
        new Promise<T>((resolve, reject) => {
          const transaction = database.transaction(stores, mode);
          const request = work(transaction);
          transaction.oncomplete = () =>
            resolve(request ? request.result : (undefined as T));
          transaction.onerror = () =>
            reject(transaction.error ?? new Error("IndexedDB"));
        }),
    );
  return {
    list: () =>
      run<KeptFile[]>(["files"], "readonly", (tx) => tx.objectStore("files").getAll()),
    read: async (hash) => {
      const value = await run<unknown>(["bytes"], "readonly", (tx) =>
        tx.objectStore("bytes").get(hash),
      );
      return value instanceof ArrayBuffer ? value : null;
    },
    write: (file, bytes) =>
      run(["files", "bytes"], "readwrite", (tx) => {
        tx.objectStore("bytes").put(bytes, file.hash);
        tx.objectStore("files").put(file);
      }),
    mark: (file) =>
      run(["files"], "readwrite", (tx) => {
        tx.objectStore("files").put(file);
      }),
    remove: (hash) =>
      run(["files", "bytes"], "readwrite", (tx) => {
        tx.objectStore("bytes").delete(hash);
        tx.objectStore("files").delete(hash);
      }),
  };
}
