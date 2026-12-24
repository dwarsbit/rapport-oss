import { invoke } from "@tauri-apps/api/core";
import { isPhone } from "./phone";

/**
 * What the phone answers a touch with:
 * - `select`: a tick, for a choice that changed (a tab, a switch, a chip);
 * - `light`: a tap, for something done on the spot (ticking a deadline off);
 * - `medium`: a firmer tap, for a start or a stop (recording);
 * - `success`, `warning`, `error`: the phone's own patterns for how something ended.
 */
export type Haptic = "select" | "light" | "medium" | "success" | "warning" | "error";

/**
 * Lets the phone answer a touch. It does nothing in a browser or on a computer, and a phone
 * that can't (or whose owner turned it off) stays silent: nothing waits for it.
 */
export function haptic(kind: Haptic = "light"): void {
  if (!isPhone) return;
  let sent: Promise<unknown>;
  try {
    sent =
      kind === "select"
        ? invoke("plugin:haptics|selection_feedback")
        : kind === "light" || kind === "medium"
          ? invoke("plugin:haptics|impact_feedback", { style: kind })
          : invoke("plugin:haptics|notification_feedback", { type: kind });
  } catch {
    return;
  }
  void sent.catch(() => {
    // An older build without it, or a phone that can't.
  });
}
