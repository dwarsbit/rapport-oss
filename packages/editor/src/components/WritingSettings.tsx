import { Switch, type SectionDef } from "@scholarkit/settings";
import { LANGUAGES, type Language, type WritingChecks } from "@scholarkit/writing";
import { t } from "@scholarkit/i18n";
import { SpellCheck, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "../lib/cn";
import { Select } from "./Select";

const CHIP =
  "inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Words or rules you added, each with a button that takes it away. */
function Chips({
  items,
  empty,
  removeLabel,
  onRemove,
}: {
  items: readonly string[];
  empty: string;
  removeLabel: (item: string) => string;
  onRemove: (item: string) => void;
}) {
  if (!items.length) return <p className="text-xs text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
      {items.map((item) => (
        <li key={item} className={cn(CHIP, "pr-0.5")}>
          {item}
          <button
            type="button"
            className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={removeLabel(item)}
            title={removeLabel(item)}
            onClick={() => onRemove(item)}
          >
            <X className="size-3" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

const NO_CHECKS = { subscribe: () => () => {}, get: () => null };

/** The Writing section of the settings: spelling, its languages, your dictionary and grammar. */
export function useWritingSection(checks: WritingChecks | undefined): SectionDef {
  const store = checks?.store;
  const settings = useSyncExternalStore(
    store?.subscribe ?? NO_CHECKS.subscribe,
    store?.get ?? NO_CHECKS.get,
  );
  const section = {
    id: "writing",
    own: true,
    label: t("Writing"),
    icon: <SpellCheck />,
  };
  if (!checks || !store || !settings) return { ...section, hidden: true, cards: [] };
  const { spelling, language, languages, words, grammar, offRules } = settings;
  return {
    ...section,
    cards: [
      {
        title: t("Spelling"),
        rows: [
          {
            id: "spelling",
            label: t("Check spelling"),
            description: t(
              "Right-click a marked word for corrections, or to add it to your dictionary. The check runs on this device.",
            ),
            keywords: t("dictionary words typo underline spellcheck"),
            control: (
              <Switch
                checked={spelling}
                label={t("Check spelling")}
                onChange={(on) => store.set({ spelling: on })}
              />
            ),
          },
          {
            id: "spelling-language",
            label: t("Spelling language"),
            keywords: t("english dutch german french spanish italian automatic"),
            control: (
              <Select<Language | "auto">
                className="w-40"
                aria-label={t("Spelling language")}
                value={language ?? "auto"}
                disabled={!spelling}
                options={[
                  { value: "auto", label: t("Find automatically") },
                  ...LANGUAGES.map(({ code, name }) => ({
                    value: code,
                    label: name,
                    lang: code,
                  })),
                ]}
                onChange={(next) => store.setLanguage(next === "auto" ? null : next)}
              />
            ),
          },
          {
            id: "spelling-languages",
            label: t("Languages you write in"),
            description: t(
              "Each paragraph is checked in the one of these it is written in. A paragraph in another language is left alone.",
            ),
            keywords: t("english dutch german french spanish italian automatic"),
            hidden: language !== null,
            control: null,
            after: (
              <div className="flex flex-wrap gap-1.5">
                {LANGUAGES.map(({ code, name }) => {
                  const on = languages.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      lang={code}
                      aria-pressed={on}
                      disabled={!spelling || (on && languages.length === 1)}
                      className={cn(
                        CHIP,
                        on
                          ? "border-tint-edge bg-tint-soft text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                      onClick={() => store.setLanguageOn(code, !on)}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            ),
          },
          {
            id: "spelling-dictionary",
            label: t("Your dictionary"),
            description: t("Words that are never marked, kept on this device."),
            keywords: t("dictionary words own names terms"),
            control: null,
            after: (
              <Chips
                items={words}
                empty={t("Words you add with a right-click show here.")}
                removeLabel={(word) => t("Remove “{word}”", { word })}
                onRemove={(word) => store.removeWord(word)}
              />
            ),
          },
        ],
      },
      {
        title: t("Grammar and style"),
        rows: [
          {
            id: "grammar",
            label: t("Check grammar and style"),
            description: t(
              "Marks grammar and style in blue. LanguageTool, on Scholarkit's server, reads the paragraphs you change and doesn't keep them.",
            ),
            note: checks.hasServer
              ? undefined
              : t("Sign in to your Scholarkit account to use it."),
            keywords: t("grammar style languagetool agreement commas"),
            control: (
              <Switch
                checked={grammar && checks.hasServer}
                disabled={!checks.hasServer}
                label={t("Check grammar and style")}
                onChange={(on) => store.set({ grammar: on })}
              />
            ),
          },
          {
            id: "grammar-rules",
            label: t("Rules you turned off"),
            keywords: t("grammar style languagetool agreement commas"),
            hidden: offRules.length === 0,
            control: null,
            after: (
              <Chips
                items={offRules}
                empty=""
                removeLabel={(rule) => t("Turn {rule} on again", { rule })}
                onRemove={(rule) => store.turnOnRule(rule)}
              />
            ),
          },
        ],
      },
    ],
  };
}
