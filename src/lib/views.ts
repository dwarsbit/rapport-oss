import { projectPage } from "@scholarkit/account-menu/addresses";

/** Rapport's addresses: every recording at /, those to check, one binder's, one recording. */

/** Where the app is: every recording, those to check, one binder's, or one recording. */
export type View =
  | { kind: "all" }
  | { kind: "to-check" }
  | { kind: "binder"; id: string }
  | { kind: "recording"; id: string };

export function viewOf(path: string): View {
  const [, first, second] = path.split("/");
  let id = "";
  try {
    id = second ? decodeURIComponent(second) : "";
  } catch {
    // Not an address Rapport made.
  }
  if (first === "to-check") return { kind: "to-check" };
  if (first === "binders" && id) return { kind: "binder", id };
  if (first === "recordings" && id) return { kind: "recording", id };
  return { kind: "all" };
}

export function pathOf(view: View): string {
  switch (view.kind) {
    case "to-check":
      return "/to-check";
    case "binder":
      return `/binders/${encodeURIComponent(view.id)}`;
    case "recording":
      return `/recordings/${encodeURIComponent(view.id)}`;
    default:
      return "/";
  }
}

export const subscribeToAddress = (listener: () => void) => {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
};

export function go(view: View) {
  window.history.pushState(null, "", pathOf(view));
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/**
 * A recording's interview in Binder, open at its transcript. The recording's id finds it, also
 * after a rename there; its path is for transcripts from before they named their recording.
 */
export function interviewPage(
  binder: string,
  recording: { id: string; item: string | null },
  from?: string,
): string {
  const query = new URLSearchParams({ recording: recording.id });
  if (recording.item) query.set("item", recording.item);
  return `${projectPage("binder", binder, from)}?${query.toString()}`;
}
