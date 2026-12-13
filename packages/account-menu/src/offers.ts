import { t } from "@scholarkit/i18n";
import type { UpgradeOffer } from "./upgrade";

/** What the upgrade dialog says for the features every app shares. An app's own features have their own. */

/** The assistant on our model, from Free. */
export const assistantOffer = (): UpgradeOffer => ({
  plan: "plus",
  feature: t("Assistant"),
  title: t("Get the assistant on our model with Plus"),
  sentence: t(
    "Ask about your work, have it checked and drafted, without a key of your own. Our model runs in the EU and isn't trained on what you send.",
  ),
});

/** More AI, when Plus used this month's credit. */
export const moreAssistantOffer = (): UpgradeOffer => ({
  plan: "pro",
  feature: t("AI credits"),
  title: t("Pro has 3 credits a month"),
  sentence: t(
    "You've used this month's AI credit on Plus. Pro has three a month, or buy extra credits and keep going.",
  ),
  highlight: t("3 AI credits a month, for every app"),
  replaces: "more-assistant",
});

/** Assistant memory, from Free. */
export const memoryOffer = (): UpgradeOffer => ({
  plan: "plus",
  feature: t("Memory"),
  title: t("Get assistant memory and more with Plus"),
  sentence: t(
    "The assistant remembers what helps next time: about you, about each app and about each project. Only you have it.",
  ),
  highlight: t("Assistant memory, in every app"),
});

/**
 * Sharing a project: from Free, Plus shares with up to 2 people; from Plus, once a project has
 * them, Pro has no limit.
 */
export const sharingOffer = ({
  binder = false,
  plan = null,
}: { binder?: boolean; plan?: string | null } = {}): UpgradeOffer =>
  plan === "plus"
    ? {
        plan: "pro",
        feature: t("Sharing"),
        title: t("Share with more people with Pro"),
        sentence: binder
          ? t(
              "Plus shares a binder with up to 2 people. With Pro, invite as many as you like. They can be on any plan.",
            )
          : t(
              "Plus shares a project with up to 2 people. With Pro, invite as many as you like. They can be on any plan.",
            ),
        highlight: t("Share projects with no limit on people"),
        replaces: "sharing",
      }
    : {
        plan: "plus",
        feature: t("Sharing"),
        title: t("Get sharing and more with Plus"),
        sentence: binder
          ? t(
              "Invite people to work in this binder with you, each with their own account. They can be on any plan.",
            )
          : t(
              "Invite people to work in this project with you, each with their own account. They can be on any plan.",
            ),
        highlight: t("Share a project with up to 2 people"),
        replaces: "plus-sharing",
      };

/** Finding papers by title or author, from Free. */
export const paperSearchOffer = (): UpgradeOffer => ({
  plan: "plus",
  feature: t("Paper search"),
  title: t("Get paper search and more with Plus"),
  sentence: t(
    "Find papers by title or author as you type, and add them with their reference.",
  ),
  highlight: t("Paper search by title or author, in every app"),
  replaces: "papers",
});

/** Every detail in paper search, from Plus. */
export const betterPaperSearchOffer = (): UpgradeOffer => ({
  plan: "pro",
  feature: t("Paper search"),
  title: t("Get improved paper search and more with Pro"),
  sentence: t(
    "Results with the year, the journal and a free PDF where there is one, so you pick the right paper.",
  ),
  highlight: t("Improved paper search results, with year, journal and free PDF"),
});
