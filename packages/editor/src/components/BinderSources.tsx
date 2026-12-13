import { Library, RefreshCw, Users } from "lucide-react";
import { useEffect, useState } from "react";
import {
  setBinderChoice,
  setBinderOn,
  useBinderChoice,
  useBinderSource,
  type CitableBinder,
} from "../references/binders";
import { cn } from "../lib/cn";
import { messageOf } from "./Dialog";
import { t, tn } from "@scholarkit/i18n";
import { Switch } from "@scholarkit/settings";

const ICON =
  "grid size-6 flex-none place-items-center rounded-[5px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50 [&>svg]:size-3.5";

/**
 * Settings: whether `@` searches the binders of the Scholarkit
 * account, and which of them. On, with every binder, until changed.
 */
export function BinderSources() {
  const source = useBinderSource();
  const choice = useBinderChoice();
  const [binders, setBinders] = useState<CitableBinder[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asks, setAsks] = useState(0);

  useEffect(() => {
    if (!source) return;
    let live = true;
    source.binders().then(
      (list) => {
        if (!live) return;
        setBinders(list);
        setProblem(null);
      },
      (error: unknown) => live && setProblem(messageOf(error)),
    );
    return () => {
      live = false;
    };
  }, [source, asks]);

  return (
    <div className="pt-1 pb-2">
      {!source ? (
        <p className="pb-1 text-xs text-muted-foreground">
          {t("Sign in to your Scholarkit account to cite from your binders.")}
        </p>
      ) : (
        <ul className="divide-y">
          <li className="flex items-center gap-2.5 py-2">
            <span className="grid size-7 flex-none place-items-center rounded-md bg-accent">
              <Library className="size-3.5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium">{t("Binders in your account")}</p>
              <p className="text-xs text-muted-foreground">
                {problem ??
                  (binders === null
                    ? t("Loading…")
                    : binders.length === 0
                      ? t(
                          "No binders yet. A binder you sync with your account shows up here.",
                        )
                      : tn(binders.length, "{count} binder", "{count} binders"))}
              </p>
            </div>
            <button
              type="button"
              className={ICON}
              title={t("Load the list again")}
              aria-label={t("Load the list again")}
              onClick={() => setAsks((n) => n + 1)}
            >
              <RefreshCw aria-hidden />
            </button>
            <Switch
              checked={choice.on}
              title={t("Search your binders when citing")}
              label={t("Search your binders when citing")}
              onChange={(on) => setBinderChoice({ ...choice, on })}
            />
          </li>
          {binders?.map((binder) => (
            <li
              key={binder.id}
              className={cn(
                "flex h-8 items-center gap-2 pl-[38px] text-[13px]",
                !choice.on && "opacity-50",
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                {binder.name}
                <span className="text-xs text-muted-foreground">
                  {" · "}
                  {tn(binder.works, "{count} source", "{count} sources")}
                  {binder.shared &&
                    ` · ${t("shared by {name}", { name: binder.owner.name })}`}
                </span>
              </span>
              {binder.shared && (
                <Users
                  className="size-3.5 flex-none text-muted-foreground"
                  aria-label={t("Shared with you")}
                />
              )}
              <Switch
                checked={!choice.off.includes(binder.id)}
                disabled={!choice.on}
                title={t("Search this binder when citing")}
                label={t("Search {source} when citing", { source: binder.name })}
                onChange={(on) => setBinderOn(binder.id, on)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
