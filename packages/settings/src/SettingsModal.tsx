import { useEffect, useRef, type ReactNode } from "react";

/**
 * A modal for the settings, for an app without a dialog of its own (Cursive and Binder): the
 * page's own `<dialog>`, closed with Escape or a click beside it. Lists inside it open in it, so
 * the top layer doesn't cover them.
 */
export function SettingsModal({
  onClose,
  label,
  children,
}: {
  onClose: () => void;
  /** The dialog's name for screen readers, such as "Settings". */
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sk-settings-modal"
      aria-label={label}
      onCancel={(event) => {
        // Closing a file picker without a file sends a cancel of its own through here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
