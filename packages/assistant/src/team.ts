import { t } from "@scholarkit/i18n";

/** What a project's team allows for AI: any, the person's own key or their computer, their computer only, or none. */
export type TeamAi = "ours" | "own" | "local" | "off";

/**
 * Why the assistant can't answer in this project with this source, when its team doesn't allow
 * it; null when it can. The server refuses our model the same way; this says it before asking.
 */
export function teamAiBlock(
  ai: TeamAi | undefined,
  source: "ours" | "own-key" | "local",
): string | null {
  if (!ai || ai === "ours") return null;
  if (ai === "off") return t("This project's team has turned off AI for its projects.");
  if (ai === "local" && source !== "local")
    return t(
      "This project's team only allows AI that runs on your computer. Choose a model on your computer in Settings.",
    );
  if (ai === "own" && source === "ours")
    return t(
      "This project's team doesn't use our AI models. Set up your own key or a model on your computer in Settings.",
    );
  return null;
}
