import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Menu, Pencil, Plus, Settings as SettingsIcon, Smartphone } from "lucide-react";
import { formatNumber, t, tn } from "@scholarkit/i18n";
import { AppLoading } from "@scholarkit/editor/components/AppShell";
import { BUTTON, messageOf } from "@scholarkit/editor/components/Dialog";
import type { Account, ServerProject } from "@scholarkit/editor/lib/account";
import { cn } from "@scholarkit/editor/lib/cn";
import {
  AppSwitcher,
  AccountCard,
  AccountMenu,
  connectTasks,
  dismissTask,
  DownloadApps,
  FeedbackProvider,
  formatCredits,
  HelpMenu,
  planName,
  SupportProvider,
  systemDetails,
  TaskTray,
  isRunning,
  useTaskList,
  useAccountChanges,
} from "@scholarkit/account-menu";
import { CREDITS_PATH, usageLevel } from "@scholarkit/account-menu/plans";
import { accountPage, signInPage } from "@scholarkit/account-menu/addresses";
import { dropStart, readStart } from "@scholarkit/account-menu/starts";
import { server, toCheck, type Recording, type RecordingList } from "@/lib/server";
import { go, pathOf, subscribeToAddress, viewOf, type View } from "@/lib/views";
import { hoursOf, lengthOf } from "@/lib/format";
import { Mark, WaveIcon } from "./components/Mark";
import { Recordings } from "./components/Recordings";
import { NewRecording, type Start } from "./components/NewRecording";
import { Check } from "./components/Check";
import { SettingsDialog } from "./components/SettingsDialog";

/** The app's name, which no language translates. */
const APP_NAME = "Rapport";

/** Whether this account can send recordings: transcription is on, and the plan has it. */
const canSend = (list: RecordingList) => list.on && list.minutes.limit > 0;

/** The binders the recordings went to, with how many each has, most first. */
function bindersIn(recordings: Recording[]) {
  const found = new Map<string, { id: string; name: string; count: number }>();
  for (const recording of recordings) {
    if (!recording.binder || recording.status === "failed") continue;
    const entry = found.get(recording.binder.id) ?? { ...recording.binder, count: 0 };
    entry.count += 1;
    found.set(recording.binder.id, entry);
  }
  return [...found.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}

export function App() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const [list, setList] = useState<RecordingList | null>(null);
  const [binders, setBinders] = useState<ServerProject[]>([]);
  const [start, setStart] = useState<Start | null>(null);
  const [settings, setSettings] = useState(false);
  const path = useSyncExternalStore(subscribeToAddress, () => window.location.pathname);
  // The sidebar over the page on a narrow window: open until the address changes.
  const [navOpenAt, setNavOpenAt] = useState<string | null>(null);
  const navOpen = navOpenAt === path;
  const setNavOpen = (open: boolean) => setNavOpenAt(open ? path : null);
  const view = useMemo(() => viewOf(path), [path]);

  const refresh = useCallback(async () => {
    try {
      const next = await server.recordings();
      setList(next);
      setProblem(null);
      return next;
    } catch (error) {
      setProblem(messageOf(error));
      return null;
    }
  }, []);
  const refreshBinders = useCallback(async () => {
    // Without an answer, the binders already shown stay.
    const next = await server.binders().catch(() => null);
    if (next) setBinders(next);
  }, []);

  useEffect(() => {
    server.me().then(
      (me) => {
        if (!me) {
          window.location.assign(signInPage(window.location.href));
          return;
        }
        setAccount(me);
        void Promise.all([refresh(), refreshBinders()]).then(([next]) => {
          // From New transcription on the dashboard: New recording opens right away, once.
          if (!next || !readStart(window.location.hash)) return;
          dropStart();
          if (canSend(next)) setStart({ mode: "upload" });
        });
      },
      (error: unknown) => setProblem(messageOf(error)),
    );
  }, [refresh, refreshBinders]);

  // Sent, transcribed, checked or removed elsewhere, such as on the phone; a binder's new name too.
  useAccountChanges(["recordings", "projects"], async () => {
    if (account) await Promise.all([refresh(), refreshBinders()]);
  });

  // The transcriptions, and the other apps' work, at the bottom right.
  const signedIn = Boolean(account);
  useEffect(
    () => (signedIn ? connectTasks(server.tasks(true)) : undefined),
    [signedIn],
  );

  // A transcript that is open is no news any more, here or in the other apps.
  const tasks = useTaskList();
  const opened =
    view.kind === "recording"
      ? tasks.find(
          (task) =>
            task.app === "rapport" && task.place.path === view.id && !isRunning(task),
        )?.id
      : undefined;
  useEffect(() => {
    if (opened) void dismissTask(opened);
  }, [opened]);

  // While a recording is transcribing, look again now and then, should a signal get lost.
  const busy = list?.recordings.some(
    (recording) => recording.status === "transcribing",
  );
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
  }, [busy, refresh]);

  if (!account || !list) {
    return (
      <AppLoading
        mark={<Mark className="size-[22px]" />}
        name={APP_NAME}
        status={problem ?? t("Opening Rapport…")}
        failed={problem !== null}
      >
        {problem && (
          <button
            type="button"
            className={BUTTON}
            onClick={() => window.location.reload()}
          >
            {t("Try again")}
          </button>
        )}
      </AppLoading>
    );
  }

  const recordings = list.recordings;
  const shownBinders = bindersIn(recordings);
  const defaultBinder =
    binders.find((binder) => binder.id === list.defaultBinder) ?? null;
  const open =
    view.kind === "recording" ? recordings.find((r) => r.id === view.id) : null;
  const avatar = (
    <AccountMenu
      account={{ ...account, photo: account.image }}
      plan={account.plan}
      loadUsage={() => server.usage()}
      onManage={() => window.location.assign(accountPage("/account"))}
      onUpgrade={(next) => window.location.assign(accountPage(next))}
      external={false}
      onSignOut={async () => {
        await server.signOut();
        window.location.assign(signInPage());
      }}
    />
  );

  const row = (target: View, label: string, icon: React.ReactNode, count?: number) => {
    const active = pathOf(target) === pathOf(view);
    return (
      <a
        key={pathOf(target)}
        href={pathOf(target)}
        className={cn("row", active && "row-active")}
        aria-current={active ? "page" : undefined}
        onClick={(event) => {
          event.preventDefault();
          go(target);
        }}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count !== undefined && <span className="count">{count}</span>}
      </a>
    );
  };

  return (
    <SupportProvider
      app="rapport"
      account={account}
      plan={account.plan}
      details={systemDetails(__APP_VERSION__, "web")}
      send={(message) => server.contactSupport(message)}
    >
      <FeedbackProvider
        app="rapport"
        account={account}
        version={__APP_VERSION__}
        send={(feedback) => server.rateExperience(feedback)}
        shouldAsk={() => server.shouldAskRating("rapport")}
      >
        <div className={cn("app", navOpen && "nav-open")}>
          <div className="scrim" onClick={() => setNavOpen(false)} />
          <aside className="sidebar">
            <div className="flex h-11 flex-none items-center gap-1 px-2 text-sm font-semibold">
              <AppSwitcher app="rapport">
                <Mark className="size-[22px]" />
              </AppSwitcher>
              <span>{APP_NAME}</span>
            </div>
            <div className="px-1 pt-1 pb-3">
              <button
                type="button"
                className={cn(BUTTON, "flex w-full items-center gap-2 text-left")}
                disabled={!canSend(list)}
                onClick={() => setStart({ mode: "upload" })}
              >
                <Plus className="size-4" aria-hidden />
                {t("New recording")}
              </button>
            </div>
            <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1">
              {row(
                { kind: "all" },
                t("All recordings"),
                <WaveIcon />,
                recordings.length,
              )}
              {row(
                { kind: "to-check" },
                t("To check"),
                <Pencil aria-hidden />,
                recordings.filter(toCheck).length,
              )}
              {shownBinders.length > 0 && (
                <>
                  <h2 className="px-2 pt-4 pb-1 text-xs text-muted-foreground">
                    {t("Saved in binders")}
                  </h2>
                  {shownBinders.map((binder) =>
                    row(
                      { kind: "binder", id: binder.id },
                      binder.name,
                      <span className="binder-dot" aria-hidden />,
                      binder.count,
                    ),
                  )}
                </>
              )}
              <Usage list={list} plan={account.plan} />
            </nav>
            <div className="flex-none border-t px-1 py-1.5">
              <DownloadApps app="rapport">
                {(open, label) => (
                  <button type="button" className="row w-full" onClick={open}>
                    <Smartphone aria-hidden />
                    {label}
                  </button>
                )}
              </DownloadApps>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="row min-w-0 flex-1"
                  onClick={() => setSettings(true)}
                >
                  <SettingsIcon aria-hidden />
                  {t("Settings")}
                </button>
                <HelpMenu
                  start="https://scholarkit.app/docs/rapport/getting-started/"
                  guide={{
                    label: t("Rapport documentation"),
                    url: "https://scholarkit.app/docs/rapport/",
                  }}
                  source="https://github.com/dwarsbit/rapport-oss"
                />
              </div>
            </div>
          </aside>

          <main className="relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[10px] bg-card shadow-[0_1px_2px_oklch(14.5%_0.008_326/5%),0_0_0_1px_var(--border)]">
            {view.kind === "recording" ? (
              open ? (
                <Check
                  key={open.id}
                  recording={open}
                  menu={
                    <button
                      type="button"
                      className="menu-button"
                      aria-label={t("Menu")}
                      onClick={() => setNavOpen(true)}
                    >
                      <Menu className="size-4" aria-hidden />
                    </button>
                  }
                  account={avatar}
                  onChange={(next) =>
                    setList(
                      (current) =>
                        current && {
                          ...current,
                          recordings: current.recordings.map((r) =>
                            r.id === next.id ? next : r,
                          ),
                        },
                    )
                  }
                />
              ) : (
                <div className="grid flex-1 place-items-center p-6 text-sm text-muted-foreground">
                  {t("There's no such recording.")}
                </div>
              )
            ) : (
              <Recordings
                view={view}
                list={list}
                defaultBinder={defaultBinder?.name ?? null}
                binderName={
                  shownBinders.find((b) => view.kind === "binder" && b.id === view.id)
                    ?.name
                }
                menu={
                  <button
                    type="button"
                    className="menu-button"
                    aria-label={t("Menu")}
                    onClick={() => setNavOpen(true)}
                  >
                    <Menu className="size-4" aria-hidden />
                  </button>
                }
                account={avatar}
                onStart={setStart}
                onRemove={async (recording, interview) => {
                  await server.remove(recording.id, { interview });
                  await refresh();
                }}
              />
            )}
          </main>

          {start && (
            <NewRecording
              start={start}
              list={list}
              binders={binders}
              plan={account.plan}
              onClose={() => {
                setStart(null);
                // Some may have been sent before it closed.
                void refresh();
              }}
              onSent={async () => {
                setStart(null);
                await Promise.all([refresh(), refreshBinders()]);
                go({ kind: "all" });
              }}
            />
          )}
          {settings && (
            <SettingsDialog
              onClose={() => setSettings(false)}
              binders={binders}
              defaultBinder={list.defaultBinder}
              onDefaultBinder={async (binder) => {
                await server.setDefaultBinder(binder);
                await refresh();
              }}
              accountCard={
                <AccountCard
                  account={{ ...account, photo: account.image }}
                  plan={account.plan}
                  loadUsage={() => server.usage()}
                  onManage={() => window.location.assign(accountPage("/account"))}
                  onUpgrade={(next) => window.location.assign(accountPage(next))}
                  external={false}
                  onSignOut={async () => {
                    await server.signOut();
                    window.location.assign(signInPage());
                  }}
                />
              }
            />
          )}
          <TaskTray
            app="rapport"
            onOpen={async ({ place }) => {
              if (!place.path) return false;
              // The list may not have heard yet that it is transcribed.
              await refresh();
              go({ kind: "recording", id: place.path });
              return true;
            }}
          />
        </div>
      </FeedbackProvider>
    </SupportProvider>
  );
}

/** This month's AI credits, the plan, and how much transcription they still have room for. */
function Usage({ list, plan }: { list: RecordingList; plan?: string }) {
  const { used, limit } = list.minutes;
  const { credits } = list;
  const left = Math.max(0, limit - used);
  /** The share of the month's credits used, 0 to 1. */
  const share =
    credits && credits.perMonth > 0
      ? Math.min(1, Math.max(0, 1 - credits.monthLeft / credits.perMonth))
      : 1;
  const level = usageLevel(share);
  const paid = plan === "plus" || plan === "pro";
  return (
    <section className="mx-1 mt-5 rounded-lg border bg-card p-3 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{t("AI this month")}</h2>
        {plan && plan !== "free" && (
          <span className="rounded-full border border-tint-edge bg-tint-soft px-1.5 text-[11px] text-tint-foreground">
            {planName(plan, { t })}
          </span>
        )}
      </div>
      {limit > 0 && credits ? (
        <>
          <p className="mt-1.5 text-muted-foreground">
            {tn(
              credits.perMonth,
              "{left} of {count} credit left",
              "{left} of {count} credits left",
              { left: formatCredits(credits.monthLeft, { formatNumber }) },
            )}
          </p>
          <div
            className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
            role="meter"
            aria-label={t("AI this month")}
            aria-valuemin={0}
            aria-valuemax={credits.perMonth}
            aria-valuenow={Math.max(0, credits.perMonth - credits.monthLeft)}
          >
            <div
              className={`h-full rounded-full ${
                level === "danger"
                  ? "bg-destructive"
                  : level === "warning"
                    ? "bg-warning"
                    : "bg-primary-fill"
              }`}
              style={{ width: `${share * 100}%` }}
            />
          </div>
          {credits.extra > 0 && (
            <p className="mt-1.5 text-muted-foreground">
              {t("{count} extra credits left", {
                count: formatCredits(credits.extra, { formatNumber }),
              })}
            </p>
          )}
          <p className="mt-1.5 text-muted-foreground">
            {t("Room for about {length} of transcription.", {
              length: left ? lengthOf(left * 60) : t("0 min"),
            })}
          </p>
          {paid && (
            <a
              className="mt-1.5 inline-block font-medium text-foreground underline underline-offset-2"
              href={accountPage(CREDITS_PATH)}
            >
              {t("Buy credits")}
            </a>
          )}
        </>
      ) : limit > 0 ? (
        <>
          <p className="mt-1.5 text-muted-foreground">
            {t("{used} of {limit}", {
              used: used ? lengthOf(used * 60) : t("0 min"),
              limit: hoursOf(limit),
            })}
          </p>
          <div
            className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
            role="meter"
            aria-label={t("Minutes used this month")}
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={Math.min(used, limit)}
          >
            <div
              className="h-full rounded-full bg-primary-fill"
              style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
            />
          </div>
        </>
      ) : (
        <p className="mt-1.5 text-muted-foreground">
          {t("Transcription comes with Plus and Pro.")}
        </p>
      )}
    </section>
  );
}
