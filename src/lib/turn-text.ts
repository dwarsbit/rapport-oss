import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { placeIn } from "./turns";

/** How long typing rests before the change goes into the binder. */
const WRITE_AFTER_MS = 400;

/** Writes what is being typed into the binder now; null while nothing is. One turn has the cursor. */
export type Typed = RefObject<(() => void) | null>;

/** The field with a turn's words: what is typed goes into the binder when typing rests. */
export function useTurnText({
  text,
  typedRef,
  onText,
}: {
  /** The turn's words as the binder has them. */
  text: string;
  typedRef: Typed;
  onText: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const shown = draft ?? text;
  // Typing that rests writes to the turn as it is then, renamed or moved meanwhile.
  const write = useRef(onText);
  useEffect(() => {
    write.current = onText;
  });

  // Browsers without field-sizing: grow the field with its words.
  useEffect(() => {
    const element = field.current;
    if (!element || CSS.supports("field-sizing", "content")) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [shown]);

  return {
    field,
    shown,
    onChange: (next: string) => {
      setDraft(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => write.current(next), WRITE_AFTER_MS);
      typedRef.current = () => {
        clearTimeout(timer.current);
        typedRef.current = null;
        write.current(next);
        setDraft(null);
      };
    },
    onBlur: () => {
      if (draft !== null) typedRef.current?.();
    },
  };
}

/** The selected words of a field, as places in the turn's words as the binder keeps them. */
export function selectionIn(field: HTMLTextAreaElement): { from: number; to: number } {
  return {
    from: placeIn(field.value, field.selectionStart),
    to: placeIn(field.value, field.selectionEnd),
  };
}

/** Enter splits a turn at the cursor, Backspace at its start joins it to the one above. */
export function turnKey(
  event: KeyboardEvent<HTMLTextAreaElement>,
  { onSplit, onJoin }: { onSplit: (at: number) => void; onJoin: () => void },
): void {
  // Enter that picks a word in an input method is not a split.
  if (event.nativeEvent.isComposing || event.shiftKey || event.ctrlKey) return;
  if (event.altKey || event.metaKey) return;
  const { selectionStart, selectionEnd } = event.currentTarget;
  if (event.key === "Enter") {
    event.preventDefault();
    onSplit(selectionIn(event.currentTarget).from);
  } else if (event.key === "Backspace" && selectionStart === 0 && selectionEnd === 0) {
    event.preventDefault();
    onJoin();
  }
}

/** Styles that decide where the words of a field are. */
const TEXT_STYLES = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariantNumeric",
  "fontFeatureSettings",
  "letterSpacing",
  "wordSpacing",
  "lineHeight",
  "textIndent",
  "tabSize",
  "paddingTop",
  "paddingLeft",
  "direction",
] as const;

/**
 * Where a selection in a field starts, from the field's top left corner. The browser doesn't say,
 * so the same words are laid out once more, unseen.
 */
export function selectionPlace(field: HTMLTextAreaElement): {
  left: number;
  top: number;
} {
  const mirror = document.createElement("div");
  const style = getComputedStyle(field);
  for (const name of TEXT_STYLES) mirror.style[name] = style[name];
  Object.assign(mirror.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: `${field.clientWidth}px`,
    boxSizing: "border-box",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    visibility: "hidden",
  });
  const selected = document.createElement("span");
  selected.textContent = field.value.slice(field.selectionStart, field.selectionEnd);
  mirror.append(
    field.value.slice(0, field.selectionStart),
    selected,
    field.value.slice(field.selectionEnd),
  );
  document.body.append(mirror);
  const box = mirror.getBoundingClientRect();
  const at = selected.getClientRects()[0] ?? box;
  mirror.remove();
  return { left: at.left - box.left, top: at.top - box.top };
}
