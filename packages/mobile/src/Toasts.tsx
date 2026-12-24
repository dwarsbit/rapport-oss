import { useEffect, useState, useSyncExternalStore } from "react";
import { t } from "@scholarkit/i18n";
import { dismissToast, shownToast, subscribeToast, type ToastMessage } from "./toast";

/** How long the message takes to fade away, as in mobile.css. */
const LEAVE_MS = 200;

/**
 * Where the messages of `toast()` show: a dark pill at the foot of the screen, above the tab bar
 * and the keyboard. One at a time; the phone app's shell has it once.
 */
export function Toasts() {
  const message = useSyncExternalStore(subscribeToast, shownToast, () => null);
  // The one on screen, which stays while it fades away.
  const [drawn, setDrawn] = useState<ToastMessage | null>(message);
  if (message && message !== drawn) setDrawn(message);
  const leaving = !message && drawn !== null;
  useEffect(() => {
    if (!leaving) return;
    const done = setTimeout(() => setDrawn(null), LEAVE_MS);
    return () => clearTimeout(done);
  }, [leaving]);

  return (
    // The region is always there, so a screen reader hears what appears in it.
    <div className="phone-toasts" role="status" aria-live="polite">
      {drawn && (
        <div
          key={drawn.id}
          className="phone-toast"
          role={drawn.failed ? "alert" : undefined}
          data-leaving={leaving ? "" : undefined}
        >
          <span>{drawn.text}</span>
          {drawn.undo && (
            <button
              type="button"
              onClick={() => {
                drawn.undo?.();
                dismissToast();
              }}
            >
              {t("Undo")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
