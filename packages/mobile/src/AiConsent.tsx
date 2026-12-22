import { t } from "@scholarkit/i18n";
import {
  answerAiConsent,
  setAiAllowed,
  useAiAllowed,
  useAiQuestion,
} from "./ai-consent";
import { Switch } from "./Parts";
import { Sheet } from "./Sheet";

/** What the app sends to Mistral. */
export type AiUse = "sources" | "pages" | "course" | "recording";

const words = (use: AiUse) => {
  switch (use) {
    case "sources":
      return {
        title: t("Send your question to Mistral?"),
        text: t(
          "Mistral runs the assistant's model in the EU. It gets your question and the parts of your sources and notes that help answer it.",
        ),
        promise: t("Mistral doesn't train its models with them."),
        allow: t("Allow and ask"),
        refuse: t("Not now"),
      };
    case "pages":
      return {
        title: t("Send your question to Mistral?"),
        text: t(
          "Mistral runs the assistant's model in the EU. It gets your question and the parts of your pages that help answer it.",
        ),
        promise: t("Mistral doesn't train its models with them."),
        allow: t("Allow and ask"),
        refuse: t("Not now"),
      };
    case "course":
      return {
        title: t("Send this to Mistral?"),
        text: t(
          "Mistral runs the assistant's model in the EU. It gets the course guide you import, or the course and deadlines you plan for.",
        ),
        promise: t("Mistral doesn't train its models with them."),
        allow: t("Allow and continue"),
        refuse: t("Not now"),
      };
    case "recording":
      return {
        title: t("Send this recording to Mistral?"),
        text: t(
          "Mistral transcribes it in the EU. It gets the recording, and the names and terms you gave with it.",
        ),
        promise: t("Make sure the people you recorded agree, too."),
        allow: t("Allow and send"),
        refuse: t("Keep on this phone for now"),
      };
  }
};

/**
 * Asks before the first question, course guide or recording goes to Mistral. Every phone app
 * that sends any shows this once, over its other sheets; it opens when a request waits for it.
 */
export function AiConsentSheet({
  use,
  openLink,
}: {
  use: AiUse;
  /** Opens a web page in the browser. */
  openLink: (url: string) => void;
}) {
  const asking = useAiQuestion();
  if (!asking) return null;
  const { title, text, promise, allow, refuse } = words(use);
  return (
    <Sheet title={title} question onClose={() => answerAiConsent(false)}>
      <p className="phone-ai-text">{text}</p>
      <p className="phone-ai-text">{promise}</p>
      <p className="phone-ai-fine">
        {t("We ask once. You can turn this off in Settings.")}{" "}
        <button
          type="button"
          className="phone-ai-link"
          onClick={() => openLink("https://scholarkit.app/privacy")}
        >
          {t("Privacy policy")}
        </button>
      </p>
      <button
        type="button"
        className="phone-button phone-primary"
        onClick={() => answerAiConsent(true)}
      >
        {allow}
      </button>
      <button
        type="button"
        className="phone-button"
        onClick={() => answerAiConsent(false)}
      >
        {refuse}
      </button>
    </Sheet>
  );
}

const switchLabel = (use: AiUse) => {
  switch (use) {
    case "sources":
    case "pages":
    case "course":
      return t("Enable AI assistant");
    case "recording":
      return t("Enable AI transcription");
  }
};

/** The switch in Settings, a row for a list of its own or among others. */
export function AiConsentRow({ use }: { use: AiUse }) {
  const allowed = useAiAllowed();
  const label = switchLabel(use);
  return (
    <div className="phone-row">
      <span className="flex-1">{label}</span>
      <Switch checked={allowed} onChange={setAiAllowed} label={label} />
    </div>
  );
}

/**
 * The Assistant section of Settings: the switch, and what it sends to whom. Turning it on here
 * doesn't open `AiConsentSheet`, so the line under it has to say so (guideline 5.1.2).
 */
export function AiConsentSettings({ use }: { use: Exclude<AiUse, "recording"> }) {
  return (
    <>
      <h3 className="phone-section">{t("Assistant")}</h3>
      <div className="phone-list">
        <AiConsentRow use={use} />
      </div>
      <p className="phone-ai-note">
        {use === "course"
          ? t("Sends your course guides and deadlines to Mistral in the EU")
          : t("Sends your questions to Mistral in the EU")}
      </p>
    </>
  );
}
