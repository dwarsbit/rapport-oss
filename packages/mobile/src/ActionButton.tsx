import { Check } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * A button that shows what its tap is doing: its label, then a turning ring with what it is
 * busy with ("Saving…"), then a check with how it ended ("Saved"). It can't be tapped again
 * while it works or once it is done.
 */
export function ActionButton({
  state = "idle",
  busyLabel,
  doneLabel,
  children,
  className = "phone-button phone-primary",
  disabled,
  ...button
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  state?: "idle" | "busy" | "done";
  /** What it is doing, with an ellipsis: "Saving…". */
  busyLabel: string;
  /** How it ended: "Saved". Without it the label comes back. */
  doneLabel?: string;
  children: ReactNode;
}) {
  const done = state === "done" && doneLabel !== undefined;
  return (
    <button
      type="button"
      {...button}
      className={`${className} phone-action`}
      data-state={state === "idle" ? undefined : state}
      aria-busy={state === "busy" || undefined}
      disabled={disabled || state !== "idle"}
    >
      {state === "busy" ? (
        <>
          <span className="phone-spinner" aria-hidden />
          {busyLabel}
        </>
      ) : done ? (
        <>
          <Check aria-hidden />
          {doneLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
