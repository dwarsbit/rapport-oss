import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { OpenBinder } from "./binder-doc";
import { findTurn, readTranscript, withText, type Turn } from "./transcript";
import { changeTurns, turnKeys, type TurnChange } from "./turns";

/** Where the cursor goes after a change: a place in the words of the turn at `index`. */
interface Cursor {
  index: number;
  at: number;
}

/**
 * Changes to the turns of an interview from its Check screen. What is still being typed goes into
 * the binder first, so it lands in the turn it was typed in; each change can be taken back.
 */
export function useTurnChanges({
  binder,
  itemPath,
  path,
  seconds,
  list,
  onChanged,
}: {
  binder: OpenBinder;
  itemPath: string;
  /** The transcript's. */
  path: string;
  /** How long the recording lasts. */
  seconds: number;
  /** The list whose fields hold the turns' words, one for each turn. */
  list: RefObject<HTMLElement | null>;
  /** Says what changed; `undo` takes it back. */
  onChanged: (change: TurnChange, undo: () => void) => void;
}) {
  const typed = useRef<(() => void) | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);

  useLayoutEffect(() => {
    if (!cursor) return;
    const field = list.current?.querySelectorAll("textarea")[cursor.index];
    field?.focus();
    field?.setSelectionRange(cursor.at, cursor.at);
  }, [cursor, list]);

  const turnsNow = () => readTranscript(binder.read(path) ?? "").turns;

  return {
    typed,
    /** Writes the words of the turn that showed at `index`. */
    write(index: number, was: Turn, text: string) {
      const current = binder.read(path);
      if (current !== null) binder.write(path, withText(current, index, text, was));
    },
    /**
     * Makes a change to the turn `was`, which showed at its `index`. `cursor` puts the cursor in
     * the text after it. Gives the turns as they are then with their keys, or null when nothing
     * could change.
     */
    make(
      change: TurnChange,
      was: Turn,
      cursor?: (before: Turn[]) => Cursor,
    ): string[] | null {
      typed.current?.();
      const before = turnsNow();
      const index = findTurn(before, change.index, was);
      if (index < 0) return null;
      const now = { ...change, index };
      const writes = changeTurns(binder.pages(), itemPath, now, seconds);
      if (!Object.keys(writes).length) return null;
      const back = binder.writeAll(writes);
      if (cursor) setCursor(cursor(before));
      onChanged(now, () => {
        typed.current?.();
        back();
        if (cursor) setCursor({ index, at: "at" in now ? now.at : 0 });
      });
      return turnKeys(turnsNow());
    },
  };
}
