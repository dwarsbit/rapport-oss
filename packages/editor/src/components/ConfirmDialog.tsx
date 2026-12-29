import { useEffect, useRef } from "react";
import { t } from "@scholarkit/i18n";
import { PRIMARY_BUTTON } from "./Dialog";

/** A question before something that can't be undone. */
export function ConfirmDialog({
  title,
  body,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  tone = "danger",
}: {
  title: string;
  body: string;
  /** What else to know before the answer, under the question. */
  children?: React.ReactNode;
  confirmLabel: string;
  /** The no, when it does something too, such as "Add as a new item". Cancel otherwise. */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Whether the yes undoes nothing for good, and asks to go ahead instead of warning. */
  tone?: "danger" | "go";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onCancel();
      }}
    >
      <div className="p-4">
        <h2 id="confirm-title" className="text-sm font-semibold">
          {title}
        </h2>
        <p className="mt-1.5 text-[13px] text-muted-foreground">{body}</p>
        {children}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="h-8 rounded-md border bg-background px-3 text-[13px] font-medium hover:bg-muted"
          >
            {cancelLabel ?? t("Cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={
              tone === "go"
                ? PRIMARY_BUTTON
                : "h-8 rounded-md bg-destructive/10 px-3 text-[13px] font-medium text-destructive hover:bg-destructive/20"
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
