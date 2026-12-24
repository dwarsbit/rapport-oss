/** A file as a project names it: its hash and its media type. */
interface FileRef {
  hash: string;
  type: string;
}

/** How many files' addresses stay at hand while a project is open. */
const MOST = 32;

/** How long an address surely stays after it was asked for: the window may still be loading it. */
const GRACE = 30_000;

interface Kept {
  url: Promise<string | null>;
  /** When it was last asked for. */
  at: number;
}

/** The addresses the window shows a project's files from. */
export interface ShownFiles {
  /**
   * The address to show a file from, made once while it is kept. `read` gives the file's bytes,
   * or null when they can't be had now: that file is tried again next time.
   */
  url(ref: FileRef, read: () => Promise<ArrayBuffer | null>): Promise<string | null>;
  /** Frees every address: the project closed. */
  free(): void;
}

const open = new Set<ShownFiles>();

const release = (kept: Kept) =>
  void kept.url.then((found) => found && URL.revokeObjectURL(found));

/**
 * Keeps the addresses the window shows a project's files from, and the memory behind them, within
 * bounds: the last few files stay, older ones are freed, and all of them go when the project
 * closes. A file that was freed is read again from the phone's copy when it is next shown.
 */
export function shownFiles({
  most = MOST,
  grace = GRACE,
}: { most?: number; grace?: number } = {}): ShownFiles {
  // In the order they were last asked for, the oldest first.
  const shown = new Map<string, Kept>();

  const trim = (now: number) => {
    for (const [hash, kept] of shown) {
      // The rest was asked for later still.
      if (shown.size <= most || now - kept.at < grace) return;
      shown.delete(hash);
      release(kept);
    }
  };

  const files: ShownFiles = {
    url: (ref, read) => {
      const now = Date.now();
      let kept = shown.get(ref.hash);
      if (kept) {
        shown.delete(ref.hash);
        kept.at = now;
      } else {
        const made: Kept = {
          url: read().then((bytes) =>
            bytes ? URL.createObjectURL(new Blob([bytes], { type: ref.type })) : null,
          ),
          at: now,
        };
        // A file that couldn't be read is tried again next time.
        const forget = () => shown.get(ref.hash) === made && shown.delete(ref.hash);
        void made.url.then((found) => found || forget(), forget);
        kept = made;
      }
      shown.set(ref.hash, kept);
      open.add(files);
      trim(now);
      return kept.url;
    },
    free: () => {
      shown.forEach(release);
      shown.clear();
      open.delete(files);
    },
  };
  open.add(files);
  return files;
}

/** Frees the addresses of every open project: the account signed out. */
export function freeShownFiles(): void {
  for (const files of [...open]) files.free();
}
