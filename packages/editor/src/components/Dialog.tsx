import { t } from "@scholarkit/i18n";
import { ChevronLeft, X } from "lucide-react";
import { useEffect, useRef } from "react";

/**
 * A dialog over the app, closed with the X in its corner, Escape or a click outside it. A
 * dialog that only shows or changes things in place needs no button row; one with an action
 * ends in Cancel and that action. A page inside a dialog passes `onBack`: a back arrow before
 * the title, and Escape goes back instead of closing.
 */
export function Dialog({
  title,
  onClose,
  onBack,
  children,
  className,
}: {
  title: string;
  onClose: () => void;
  /** Back to the dialog's first page. */
  onBack?: () => void;
  children: React.ReactNode;
  /** Added to the dialog's own, such as a wider width. */
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // It opens on its first field or button. A dialog with something before the field to type
    // in, such as tabs, marks that field: React's autoFocus comes too early, while it's closed.
    dialog.querySelector<HTMLElement>("[data-first-focus]")?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      className={className ? `confirm ${className}` : "confirm"}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        // Closing a file picker without a file sends a cancel of its own through here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        (onBack ?? onClose)();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="p-4">
        <div className="flex items-center gap-1 pr-7">
          {onBack && (
            <button
              type="button"
              data-dialog-back
              className="-my-1 -ml-1.5 grid size-7 flex-none place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t("Go back")}
              title={t("Go back")}
              onClick={onBack}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
          )}
          <h2 id="dialog-title" className="text-sm font-semibold">
            {title}
          </h2>
        </div>
        {children}
      </div>
      {/* Last in the dialog, so the first field keeps the focus when it opens. */}
      <button
        type="button"
        className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t("Close")}
        title={t("Close")}
        onClick={onClose}
      >
        <X className="size-4" aria-hidden />
      </button>
    </dialog>
  );
}

export const BUTTON =
  "h-8 rounded-md border bg-background px-3 text-[13px] font-medium hover:bg-muted disabled:opacity-50";
export const PRIMARY_BUTTON =
  "h-8 rounded-md border border-primary-edge bg-primary-fill px-3 text-[13px] font-medium text-primary-foreground hover:bg-primary-fill/85 disabled:opacity-50";
export const QUIET_BUTTON =
  "h-8 rounded-md px-3 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50";
export const HEADER_BUTTON =
  "inline-flex h-6 flex-none items-center gap-1.5 rounded-[5px] border bg-background px-2.5 text-xs font-medium hover:bg-muted";

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
