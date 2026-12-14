import { t as activeT } from "@scholarkit/i18n";
import type { MenuItem } from "./menu";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac/.test(navigator.platform || navigator.userAgent);

/** "⌘C" on a Mac, "Ctrl+C" elsewhere. */
const mod = (key: string) => (isMac ? `⌘${key}` : `Ctrl+${key}`);

const TEXT_INPUTS = new Set([
  "",
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
]);

/** The field or editable area an event happened in, if any. */
export function editableOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const field = target.closest("input, textarea");
  if (field instanceof HTMLTextAreaElement) return field;
  if (field instanceof HTMLInputElement) {
    return TEXT_INPUTS.has(field.type) ? field : null;
  }
  const area = target.closest<HTMLElement>(
    '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
  );
  return area;
}

/**
 * Cut, Copy, Paste and Select all for the field or editable area the menu opened in, with
 * the selection it had then. Paste reads the clipboard as plain text: some browsers ask
 * for that once.
 */
export function editEntries(
  target: EventTarget | null,
  /** The translator of a page rendered on the server; the app's own by default. */
  translate?: (message: string) => string,
): MenuItem[] {
  const t = translate ?? activeT;
  const area = editableOf(target);
  if (!area) return [];
  const field =
    area instanceof HTMLInputElement || area instanceof HTMLTextAreaElement
      ? area
      : null;
  const readOnly = field ? field.readOnly || field.disabled : !area.isContentEditable;
  // The menu takes focus; the selection as it was goes back before each action.
  const start = field?.selectionStart ?? null;
  const end = field?.selectionEnd ?? null;
  const selection = field ? null : window.getSelection();
  const range =
    selection && selection.rangeCount && area.contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange()
      : null;
  const selected = field
    ? start !== null && end !== null && start !== end && field.type !== "password"
    : Boolean(range && !range.collapsed);

  const restore = () => {
    area.focus({ preventScroll: true });
    if (field && start !== null && end !== null) {
      field.setSelectionRange(start, end);
    } else if (range) {
      const now = window.getSelection();
      now?.removeAllRanges();
      now?.addRange(range);
    }
  };

  const canPaste =
    !readOnly &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.clipboard?.readText);

  return [
    {
      label: t("Cut"),
      shortcut: mod("X"),
      disabled: readOnly || !selected,
      onSelect: () => {
        restore();
        document.execCommand("cut");
      },
    },
    {
      label: t("Copy"),
      shortcut: mod("C"),
      disabled: !selected,
      onSelect: () => {
        restore();
        document.execCommand("copy");
      },
    },
    {
      label: t("Paste"),
      shortcut: mod("V"),
      disabled: !canPaste,
      onSelect: () => {
        void navigator.clipboard.readText().then(
          (text) => {
            restore();
            if (text) document.execCommand("insertText", false, text);
          },
          // Turned down: the keyboard still pastes.
          () => restore(),
        );
      },
    },
    "separator",
    {
      label: t("Select all"),
      shortcut: mod("A"),
      onSelect: () => {
        area.focus({ preventScroll: true });
        if (field) field.select();
        else document.execCommand("selectAll");
      },
    },
  ];
}
