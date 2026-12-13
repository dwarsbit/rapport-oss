/**
 * The Memory card of the Assistant section, the same in every app: whether the assistant
 * remembers in this app and in this project, and clearing what it remembers. The notes
 * themselves are never shown. The app passes how to reach the account (`MemoryControls`) and its
 * own select, so the card looks like the rest of its settings.
 */

import { memoryOffer, useUpgrade } from "@scholarkit/account-menu";
import { t } from "@scholarkit/i18n";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type MemoryValue = "on" | "off" | "follow";

/** GET /api/assistant/memory/settings, as the card reads it. */
export interface MemoryState {
  planAllows: boolean;
  account: boolean;
  app: MemoryValue | null;
  project: MemoryValue | null;
  on: boolean;
}

export type MemoryClear = "project" | "app" | "all";

/** The account's memory where the app works now. */
export interface MemoryControls {
  /** Whether a project (or binder) is open: it has its own setting then. */
  project: boolean;
  settings(): Promise<MemoryState>;
  set(which: "app" | "project", value: MemoryValue): Promise<MemoryState>;
  clear(what: MemoryClear): Promise<void>;
}

export interface MemorySelectProps {
  id: string;
  label: string;
  value: MemoryValue;
  options: { value: MemoryValue; label: string }[];
  disabled?: boolean;
  onChange: (value: MemoryValue) => void;
}

const messageOf = (error: unknown) =>
  error instanceof Error && error.message
    ? error.message
    : t("Couldn't save. Check your connection and try again.");

export function MemorySettings({
  memory,
  appName,
  projectName,
  binder = false,
  select,
  onPlans,
}: {
  memory: MemoryControls;
  /** The app's name: "Cursive". */
  appName: string;
  /** The open project's name, for its row. */
  projectName?: string;
  /** Binder calls its projects binders. */
  binder?: boolean;
  /** The app's own select. */
  select: (props: MemorySelectProps) => ReactNode;
  /** Opens the plans, for Free. */
  onPlans?: () => void;
}) {
  const upgrade = useUpgrade();
  const [state, setState] = useState<MemoryState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirming, setConfirming] = useState<MemoryClear | null>(null);
  const [cleared, setCleared] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    memory.settings().then(
      (next) => current && setState(next),
      (error: unknown) => current && setProblem(messageOf(error)),
    );
    return () => {
      current = false;
    };
  }, [memory]);

  // The menu closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      if (!menuBox.current?.contains(event.target as Node)) setMenu(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const change = async (which: "app" | "project", value: MemoryValue) => {
    setPending(true);
    setProblem(null);
    try {
      setState(await memory.set(which, value));
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setPending(false);
    }
  };

  const clear = async (what: MemoryClear) => {
    setPending(true);
    setProblem(null);
    try {
      await memory.clear(what);
      setConfirming(null);
      setCleared(true);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setPending(false);
    }
  };

  const allowed = state?.planAllows ?? true;
  const accountOn = state?.account ?? false;
  const appOn = state?.app === "on" ? true : state?.app === "off" ? false : accountOn;

  const choices: { value: MemoryClear; label: string; danger?: boolean }[] = [
    ...(memory.project
      ? [
          {
            value: "project" as const,
            label: binder ? t("About this binder") : t("About this project"),
          },
        ]
      : []),
    { value: "app", label: t("About {app}", { app: appName }) },
    { value: "all", label: t("Everything, in all apps"), danger: true },
  ];
  const question =
    confirming === "project"
      ? binder
        ? t("Clear what the assistant remembers about this binder?")
        : t("Clear what the assistant remembers about this project?")
      : confirming === "app"
        ? t("Clear what the assistant remembers about {app}?", { app: appName })
        : t("Clear everything the assistant remembers, in all apps?");

  const seePlans = upgrade ? () => upgrade(memoryOffer()) : onPlans;
  return (
    <section className="sk-settings-card" aria-label={t("Memory")}>
      <div className="sk-settings-card-head">
        <h4 className="sk-settings-card-title">{t("Memory")}</h4>
      </div>
      {state && !allowed ? (
        <div className="sk-settings-row">
          <div className="sk-settings-row-line">
            <div className="sk-settings-row-text">
              <p className="sk-settings-row-label">
                {t("Remember things across conversations")}
              </p>
              <div className="sk-settings-row-note">
                {t("Assistant memory comes with Plus and Pro.")}
              </div>
            </div>
            {seePlans && (
              <div className="sk-settings-row-control">
                <button type="button" className="sk-settings-button" onClick={seePlans}>
                  {t("See plans")}
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="sk-settings-row">
            <div className="sk-settings-row-line">
              <div className="sk-settings-row-text">
                <p className="sk-settings-row-label">
                  {t("In {app}", { app: appName })}
                </p>
                <div className="sk-settings-row-note">
                  {accountOn
                    ? t(
                        "Your account has memory on. {app} follows it, unless you choose here.",
                        { app: appName },
                      )
                    : t(
                        "Your account has memory off. {app} follows it, unless you choose here.",
                        { app: appName },
                      )}
                </div>
              </div>
              <div className="sk-settings-row-control">
                {select({
                  id: "memory-app",
                  label: t("In {app}", { app: appName }),
                  value: state?.app ?? "follow",
                  disabled: !state || pending,
                  options: [
                    {
                      value: "follow",
                      label: accountOn
                        ? t("Same as your account (on)")
                        : t("Same as your account (off)"),
                    },
                    { value: "on", label: t("On") },
                    { value: "off", label: t("Off") },
                  ],
                  onChange: (value) => void change("app", value),
                })}
              </div>
            </div>
          </div>
          {memory.project && (
            <div className="sk-settings-row">
              <div className="sk-settings-row-line">
                <div className="sk-settings-row-text">
                  <p className="sk-settings-row-label">
                    {binder ? t("In this binder") : t("In this project")}
                  </p>
                  <div className="sk-settings-row-note">
                    {projectName ? `${projectName}. ` : ""}
                    {binder
                      ? t("Only for you, also when the binder is shared.")
                      : t("Only for you, also when the project is shared.")}
                  </div>
                </div>
                <div className="sk-settings-row-control">
                  {select({
                    id: "memory-project",
                    label: binder ? t("In this binder") : t("In this project"),
                    value: state?.project ?? "follow",
                    disabled: !state || pending,
                    options: [
                      {
                        value: "follow",
                        label: appOn
                          ? t("Same as {app} (on)", { app: appName })
                          : t("Same as {app} (off)", { app: appName }),
                      },
                      { value: "on", label: t("On") },
                      { value: "off", label: t("Off") },
                    ],
                    onChange: (value) => void change("project", value),
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}
      <div className="sk-settings-row">
        <div className="sk-settings-row-line">
          <div className="sk-settings-row-text">
            <p className="sk-settings-row-label">{t("Clear memory")}</p>
            <div className="sk-settings-row-note">
              {t("What the assistant remembers. It can't be shown or undone.")}
            </div>
          </div>
          {!confirming && (
            <div
              className="sk-settings-row-control sk-settings-menu-anchor"
              ref={menuBox}
            >
              <button
                type="button"
                className="sk-settings-button"
                data-tone="danger"
                aria-haspopup="menu"
                aria-expanded={menu}
                onClick={() => {
                  setCleared(false);
                  setMenu(!menu);
                }}
              >
                {t("Clear…")}
              </button>
              {menu && (
                <div className="sk-settings-menu" role="menu">
                  <p className="sk-settings-menu-title">
                    {t("Clear what the assistant remembers")}
                  </p>
                  {choices.map((choice) => (
                    <button
                      key={choice.value}
                      type="button"
                      role="menuitem"
                      data-tone={choice.danger ? "danger" : undefined}
                      onClick={() => {
                        setMenu(false);
                        setConfirming(choice.value);
                      }}
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        {confirming && (
          <div className="sk-settings-confirm" role="alertdialog" aria-label={question}>
            <p>{question}</p>
            <button
              type="button"
              className="sk-settings-button"
              onClick={() => setConfirming(null)}
            >
              {t("Cancel")}
            </button>
            <button
              type="button"
              className="sk-settings-button"
              data-tone="destructive"
              disabled={pending}
              onClick={() => void clear(confirming)}
            >
              {t("Clear memory")}
            </button>
          </div>
        )}
        {cleared && (
          <p className="sk-settings-status" role="status">
            {t("Memory cleared.")}
          </p>
        )}
      </div>
      {problem && (
        <p className="sk-settings-status" data-tone="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
