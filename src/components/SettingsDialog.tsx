import { useState, type ReactNode } from "react";
import { Mic, Palette, SlidersHorizontal, UserRound } from "lucide-react";
import {
  LANGUAGES,
  PSEUDO_LANGUAGE,
  resolveLanguage,
  savedLanguage,
  SYSTEM,
  t,
} from "@scholarkit/i18n";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { Select } from "@scholarkit/editor/components/Select";
import type { ServerProject } from "@scholarkit/editor/lib/account";
import {
  Settings,
  SettingsModal,
  SettingsRow,
  ThemeTiles,
  useTheme,
  type SectionDef,
} from "@scholarkit/settings";
import { languageCodes, switchLanguage } from "@/lib/languages";
import { theme } from "@/lib/theme";
import { Mark } from "./Mark";

const FIELD =
  "h-7 w-56 rounded-md border bg-background px-2 text-[13px] outline-none focus:border-ring";
/** The Select's value for "Rapport makes Transcriptions". */
const NONE = "\u0000none";

/** A language's own name, for the list and the system choice. */
function nameOf(code: string): string {
  if (code === PSEUDO_LANGUAGE.code) return PSEUDO_LANGUAGE.name;
  return LANGUAGES.find((l) => l.code === code)?.name ?? code;
}

/** Rapport's settings: the language, the theme and the account, then the binder recordings go to. */
export function SettingsDialog({
  onClose,
  binders,
  defaultBinder,
  onDefaultBinder,
  accountCard,
}: {
  onClose: () => void;
  binders: ServerProject[];
  defaultBinder: string | null;
  onDefaultBinder: (binder: string | null) => Promise<void>;
  accountCard: ReactNode;
}) {
  const [section, setSection] = useState("general");
  const mode = useTheme(theme);
  const sections: SectionDef[] = [
    {
      id: "general",
      label: t("General"),
      icon: <SlidersHorizontal />,
      cards: [
        {
          title: t("Language"),
          hidden: languageCodes.length < 2,
          rows: [
            {
              id: "language",
              label: t("Interface language"),
              keywords: t("language translation locale menus"),
              control: null,
            },
          ],
          content: <LanguageSetting />,
        },
      ],
    },
    {
      id: "appearance",
      label: t("Appearance"),
      icon: <Palette />,
      cards: [
        {
          title: t("Theme"),
          rows: [
            {
              id: "theme",
              label: t("Mode"),
              description: t("Light, dark, or the same as your system."),
              keywords: t("theme light dark system night colors appearance"),
              control: null,
              after: <ThemeTiles value={mode} onChange={theme.set} />,
            },
          ],
        },
      ],
    },
    {
      id: "account",
      label: t("Account"),
      icon: <UserRound />,
      cards: [
        {
          title: t("Scholarkit account"),
          rows: [
            {
              id: "account",
              label: t("Scholarkit account"),
              keywords: t(
                "sign in sign out login logout account avatar plan free plus pro usage storage upgrade manage",
              ),
              control: null,
            },
          ],
          content: accountCard,
        },
      ],
    },
    {
      id: "recordings",
      own: true,
      label: t("Recordings"),
      icon: <Mic />,
      cards: [
        {
          title: t("Recordings"),
          rows: [
            {
              id: "default-binder",
              label: t("Save new recordings in"),
              keywords: t("binder default transcriptions save interviews"),
              control: null,
            },
          ],
          content: (
            <DefaultBinder
              binders={binders}
              value={defaultBinder}
              onChange={onDefaultBinder}
            />
          ),
        },
      ],
    },
  ];
  return (
    <SettingsModal label={t("Settings")} onClose={onClose}>
      <Settings
        sections={sections}
        section={section}
        onSectionChange={setSection}
        app={{ name: "Rapport", icon: <Mark /> }}
        footer={`Rapport ${__APP_VERSION__}`}
        onClose={onClose}
      />
    </SettingsModal>
  );
}

function DefaultBinder({
  binders,
  value,
  onChange,
}: {
  binders: ServerProject[];
  value: string | null;
  onChange: (binder: string | null) => Promise<void>;
}) {
  const [current, setCurrent] = useState(value ?? NONE);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <SettingsRow
      label={t("Save new recordings in")}
      description={t(
        "The binder New recording picks for you. You can pick another one for each recording.",
      )}
      control={
        <Select
          id="default-binder"
          className={FIELD}
          aria-label={t("Save new recordings in")}
          value={current}
          options={[
            ...(value === null
              ? [{ value: NONE, label: t("A new Transcriptions binder") }]
              : []),
            ...binders.map((binder) => ({
              value: binder.id,
              label: binder.name,
              icon: <span className="binder-dot" aria-hidden />,
            })),
          ]}
          onChange={(next) => {
            const before = current;
            setCurrent(next);
            setProblem(null);
            onChange(next === NONE ? null : next).catch((error: unknown) => {
              setCurrent(before);
              setProblem(messageOf(error));
            });
          }}
        />
      }
    >
      {problem && <p className="pb-2 text-xs text-destructive">{problem}</p>}
    </SettingsRow>
  );
}

function LanguageSetting() {
  const [value, setValue] = useState(savedLanguage);
  const system = nameOf(resolveLanguage(SYSTEM, navigator.languages, languageCodes));
  return (
    <SettingsRow
      label={t("Interface language")}
      description={t(
        "Menus, buttons and messages. Transcripts keep their own language. Rapport reloads to switch.",
      )}
      control={
        <Select
          id="interface-language"
          className={FIELD}
          aria-label={t("Interface language")}
          value={value}
          options={[
            { value: SYSTEM, label: t("System ({language})", { language: system }) },
            ...languageCodes.map((code) => ({
              value: code,
              label: nameOf(code),
              lang: code,
            })),
          ]}
          onChange={(next) => {
            if (next === value) return;
            setValue(next);
            switchLanguage(next);
          }}
        />
      }
    />
  );
}
