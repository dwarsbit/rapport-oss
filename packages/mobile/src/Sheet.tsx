import { useEffect, useId, useRef, type ReactNode } from "react";
import { t } from "@scholarkit/i18n";

/**
 * A sheet that slides up from the foot of the screen, the phone's dialog: a title, what it asks
 * and its buttons. Tapping outside it, the close button or Escape (a keyboard) closes it. It
 * stays above the keyboard and the home indicator.
 */
export function Sheet({
  title,
  onClose,
  action,
  closeLabel,
  children,
}: {
  title: string;
  onClose: () => void;
  /** A button at the head's end, such as Save. */
  action?: ReactNode;
  /** The close button's words, where there is nothing left to cancel. */
  closeLabel?: string;
  children: ReactNode;
}) {
  const heading = useId();
  const sheet = useRef<HTMLDivElement>(null);

  // The latest onClose, so a new one each render doesn't move the focus back to the sheet.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    window.addEventListener("keydown", onKey);
    // Focus moves into the sheet, and back where it was once the sheet closes.
    const before = document.activeElement as HTMLElement | null;
    // A field that took the focus itself (autoFocus) keeps it.
    if (!sheet.current?.contains(document.activeElement)) sheet.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);

  return (
    <div className="phone-sheet-layer">
      <div className="phone-scrim" onClick={onClose} />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        tabIndex={-1}
        className="phone-sheet"
      >
        <div className="phone-grab" aria-hidden />
        <div className="phone-sheet-head">
          <button type="button" className="phone-link" onClick={onClose}>
            {closeLabel ?? t("Cancel")}
          </button>
          <h2 id={heading}>{title}</h2>
          <span className="phone-sheet-action">{action}</span>
        </div>
        <div className="phone-sheet-body">{children}</div>
      </div>
    </div>
  );
}
