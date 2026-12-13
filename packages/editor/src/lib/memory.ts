/**
 * The assistant's memory where an app works now: the app, and the project open in it. One object
 * serves both the conversation (`AssistantMemory` in @scholarkit/assistant: its notes and the
 * `remember` tool) and the Memory card of the settings (`MemoryControls` in @scholarkit/settings).
 */

import type {
  AccountServer,
  MemoryNotes,
  MemoryPlace,
  MemorySetting,
  MemorySettings,
} from "./account";

export interface MemoryHere {
  appName: string;
  /** Whether a project is open: it has its own notes and its own setting. */
  project: boolean;
  load(): Promise<MemoryNotes>;
  remember(
    level: "you" | "app" | "project",
    note: string,
    replaces?: string,
  ): Promise<void>;
  settings(): Promise<MemorySettings>;
  set(which: "app" | "project", value: MemorySetting): Promise<MemorySettings>;
  clear(what: "project" | "app" | "all"): Promise<void>;
}

/** The memory of `server`'s app at `place`: a project in the account, a desktop folder, or neither. */
export function memoryAt(
  server: AccountServer,
  appName: string,
  place: MemoryPlace,
): MemoryHere {
  return {
    appName,
    project: Boolean(place.project || place.folder),
    load: () => server.memoryNotes(place),
    remember: (level, note, replaces) => server.remember(place, level, note, replaces),
    settings: () => server.memorySettings(place),
    set: (which, value) => server.setMemory(place, which, value),
    clear: (what) => server.clearMemory(place, what),
  };
}

const FOLDER_ID = /^[A-Za-z0-9_-]{16,64}$/;

function newFolderId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The id a desktop folder outside the account goes by in memory. Kept with the app, one per
 * folder path, as the folder's link is: the folder itself holds nothing but the pages. Null where
 * nothing can be kept.
 */
export function folderMemoryId(storageKey: string, dir: string): string | null {
  try {
    const raw = localStorage.getItem(storageKey);
    const ids = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
    const known = ids[dir];
    if (typeof known === "string" && FOLDER_ID.test(known)) return known;
    const id = newFolderId();
    localStorage.setItem(storageKey, JSON.stringify({ ...ids, [dir]: id }));
    return id;
  } catch {
    return null;
  }
}
