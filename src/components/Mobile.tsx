import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { connectTo, type Connect } from "@scholarkit/editor/lib/sync";
import { PLAN_CREDITS, CREDIT_EXAMPLES } from "@scholarkit/account-menu/plans";
import { invoke } from "@tauri-apps/api/core";
import { AudioLines, Check, Mic } from "lucide-react";
import type { Account, ServerProject } from "@scholarkit/editor/lib/account";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { t, tn } from "@scholarkit/i18n";
import {
  AiConsentRow,
  AiConsentSheet,
  HeaderButton,
  PhoneAccountApp,
  PhoneHeader,
  PushAskSheet,
  Sheet,
  Stack,
  TabViews,
  onPush,
  StoreServer,
  Switch,
  TabBar,
  loadPhoneStore,
  usePurchases,
  askAiConsent,
  haptic,
  toast,
  type PhoneStore,
  type Tab,
} from "@scholarkit/mobile";
import {
  AccountCard,
  Avatar,
  SupportProvider,
  systemDetails,
  UpgradeProvider,
} from "@scholarkit/account-menu";
import { fromPhone, pageAddress } from "@scholarkit/account-menu/addresses";
import {
  RapportServer,
  phoneTransport,
  toCheck,
  type Recording as AccountRecording,
  type RecordingList,
} from "@/lib/server";
import type { PhoneTab } from "@/lib/phone";
import { lengthOf, sizeOf } from "@/lib/format";
import {
  answerAsk,
  forgetPhone,
  readyOn,
  registerPhone,
  setReady,
  shouldAsk,
} from "@/lib/phone-push";
import { importFile, listImports, removeImport } from "@/lib/phone-send";
import {
  claimed,
  isOthers,
  loadOwners,
  owned,
  saveOwners,
  type Owners,
} from "@/lib/owners";
import {
  arrived,
  failedRemotes,
  sentPart,
  shownInAccount,
  type SendDetails,
  type Sending,
} from "@/lib/queue";
import {
  allowMicrophone,
  defaultName,
  recorder,
  roomLabel,
  type PhoneRecording,
  type RecorderStatus,
} from "@/lib/recorder";
import { Mark } from "./Mark";
import { PhoneRecord } from "./phone/PhoneRecord";
import { PhoneRecording as Recording, WAVE_BARS } from "./phone/PhoneRecording";
import { LocalRow, OthersSheet } from "./phone/PhoneLocal";
import { PhoneRecordings } from "./phone/PhoneRecordings";
import { PhoneSettings } from "./phone/PhoneSettings";
import { PhoneSend } from "./phone/PhoneSend";
import { PhoneCheck } from "./phone/PhoneCheck";
import { useSending, type Waiting } from "./phone/useSending";

/**
 * Rapport on the phone: recording first. Signed in to the Scholarkit account, it records an
 * interview or lecture, also with the screen locked, and sends it to be transcribed into a
 * binder. The recordings belong to the account, so there is no project to pick.
 */

const server = new RapportServer(phoneTransport);
/** The app's name, which no language translates. */
const APP_NAME = "Rapport";

/** The sync service on the account's server: wss: for https:. */
const syncAddress = async () =>
  `${(await invoke<string>("account_server")).replace(/^http/, "ws")}/api/sync`;

/** A binder's live sync, signed in with a short ticket the account's token buys, on each connect. */
const connectPhone: Connect = async (id, doc) =>
  connectTo(await syncAddress(), async () => (await server.syncTicket(id)).ticket)(
    id,
    doc,
  );
/** The binder the server makes for recordings without one (TRANSCRIPTIONS in apps/api/src/rapport.ts). */
export const TRANSCRIPTIONS = "Transcriptions";

const openLink = (url: string) =>
  void invoke("open_in_browser", { url }).catch(() => {});

/** Where an older app gets its update: Rapport's page, which links the stores. */
const openStore = () => openLink("https://scholarkit.app/rapport");

/** Opens a page of the account in the browser, without the plans and credits it sells there. */
const openAccountPage = (path: string) =>
  void invoke<string>("account_server").then((url) =>
    invoke("open_in_browser", { url: pageAddress(fromPhone(path), url) }),
  );

/** The server's side of store purchases, and the phone's store, loaded once. */
const storeServer = new StoreServer(phoneTransport, "rapport");
const BUNDLE_ID = "com.dwarsbit.rapport";
let phoneStore: Promise<PhoneStore | null> | null = null;
const loadStore = () =>
  (phoneStore ??= loadPhoneStore(
    /Android/.test(navigator.userAgent) ? "android" : "ios",
  ).catch(() => null));

const fail = (error: unknown): never => {
  throw new Error(typeof error === "string" ? error : String(error));
};

/** The recordings and binders, read again when the app comes back to the front. */
function useRecordings() {
  const [list, setList] = useState<RecordingList | null>(null);
  const [binders, setBinders] = useState<ServerProject[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  /** Done once the recordings are read; the binders follow on their own. */
  const reload = useCallback(async () => {
    void server.binders().then(setBinders, () => {});
    await server.recordings().then(
      (next) => {
        setList(next);
        setProblem(null);
      },
      (error: unknown) => setProblem(messageOf(error)),
    );
  }, []);
  useEffect(() => {
    void reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);
  return { list, setList, binders, problem, reload };
}

/**
 * The recorder as the page sees it: what runs, the latest levels for the waveform, and the
 * recordings kept on this phone. While a recording runs and the app is in front, it is asked
 * four times a second; changes from the notification or the lock screen come as they happen.
 */
function useRecorder() {
  const [status, setStatus] = useState<RecorderStatus>({ active: false });
  const [levels, setLevels] = useState<number[]>([]);
  const [onPhone, setOnPhone] = useState<PhoneRecording[]>([]);
  /** Files brought in from Files, waiting as recordings do. */
  const [imported, setImported] = useState<PhoneRecording[]>([]);
  /** The ids of everything kept on this phone, once it is read. */
  const [kept, setKept] = useState<string[] | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [available, setAvailable] = useState(true);
  const level = useRef<number[]>([]);

  const show = useCallback((next: RecorderStatus) => {
    setStatus(next);
    if (next.active && next.state === "recording") {
      level.current = [...level.current, next.level ?? 0].slice(-WAVE_BARS);
      setLevels(level.current);
    }
  }, []);

  /** Reads what is on the phone again: its ids, or null when it can't be read. */
  const reload = useCallback(async (): Promise<string[] | null> => {
    void recorder.room().then(setRoom, () => {});
    const listed = recorder.list().then(
      (list) => {
        setOnPhone(
          list.filter(
            (recording) =>
              recording.state !== "recording" && recording.state !== "paused",
          ),
        );
        return list;
      },
      () => null,
    );
    const files = listImports().then(
      (list) => {
        setImported(list);
        return list;
      },
      () => null,
    );
    return Promise.all([listed, files]).then(([recorded, imported]) => {
      const ids =
        recorded && imported && [...recorded, ...imported].map((one) => one.id);
      if (ids) setKept(ids);
      return ids;
    });
  }, []);

  useEffect(() => {
    let live = true;
    void recorder.status().then(
      (next) => live && show(next),
      // Not the phone app: nothing records here.
      () => live && setAvailable(false),
    );
    void reload();
    const listening = recorder.onChange((next) => {
      show(next);
      if (!next.active) void reload();
    });
    return () => {
      live = false;
      void listening.then(
        (listener) => listener.unregister(),
        () => {},
      );
    };
  }, [show, reload]);

  useEffect(() => {
    if (!status.active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible")
        void recorder.status().then(show, () => {});
    }, 250);
    return () => clearInterval(timer);
  }, [status.active, show]);

  const run = (action: () => Promise<RecorderStatus>) =>
    void action().then(show, (error: unknown) => setProblem(messageOf(error)));

  return {
    status,
    levels,
    onPhone,
    imported,
    kept,
    room,
    problem,
    stopping,
    available,
    reload,
    start: async () => {
      setProblem(null);
      try {
        if (!(await allowMicrophone())) {
          setProblem(
            t(
              "Rapport may not use the microphone. Allow it in the phone's Settings to record.",
            ),
          );
          return;
        }
        level.current = [];
        setLevels([]);
        show(await recorder.start(defaultName(new Date())));
      } catch (error) {
        setProblem(messageOf(error));
      }
    },
    pause: () => run(recorder.pause),
    resume: () => run(recorder.resume),
    mark: () => run(() => recorder.mark()),
    label: (index: number, label: string) => run(() => recorder.label(index, label)),
    /** Stops, and answers with the recording once it is kept on the phone. */
    stop: async (): Promise<PhoneRecording | null> => {
      setStopping(true);
      try {
        const stopped = await recorder.stop();
        show({ active: false });
        void reload();
        return stopped;
      } catch (error) {
        setProblem(messageOf(error));
        return null;
      } finally {
        setStopping(false);
      }
    },
  };
}

function OpenRapport({
  account,
  onSignOut,
}: {
  account: Account;
  onSignOut: () => Promise<void>;
}) {
  const [tab, setTab] = useState<PhoneTab>("record");
  const [setting, setSetting] = useState(false);
  /** Which binder the picker sets: the next recording's, or the default. */
  const [picking, setPicking] = useState<"next" | "default" | "send" | null>(null);
  const { list, setList, binders, problem, reload } = useRecordings();
  const recording = useRecorder();
  // The account each recording on this phone was made with: another account's waits. What is
  // on the phone with no account kept is this account's, as a new recording is.
  const [stored, setStored] = useState<Owners>(loadOwners);
  const running = recording.status.active ? recording.status.id : undefined;
  const owners = useMemo(() => {
    const read = recording.kept ? claimed(stored, recording.kept, account.id) : stored;
    return running ? owned(read, running, account.id) : read;
  }, [stored, recording.kept, running, account.id]);
  useEffect(() => saveOwners(owners), [owners]);
  const others = (id: string) => isOthers(owners, id, account.id);
  const sending = useSending({
    server,
    recordings: list?.recordings ?? null,
    onSent: reload,
    keptOnPhone: recording.reload,
    held: others,
  });
  /** The recording of another account that was tapped. */
  const [othersOpen, setOthersOpen] = useState<{
    recording: PhoneRecording;
    from: Sending["from"];
  } | null>(null);
  /** The recording Transcribe is open for, and the binder it goes to there. */
  const [sendFor, setSendFor] = useState<{
    recording: PhoneRecording;
    from: Sending["from"];
  } | null>(null);
  const [sendBinder, setSendBinder] = useState<string | null>(null);
  const [importing, setImporting] = useState<number | undefined>(undefined);
  /** The recording Check is open for. */
  const [checking, setChecking] = useState<AccountRecording | null>(null);
  const [asking, setAsking] = useState(false);
  const [ready, setReadyShown] = useState(readyOn);

  // "A transcript is ready to check": the phone's token to the server, and the list read again
  // when one comes while the app is open.
  useEffect(() => {
    void registerPhone(server).catch(() => {});
    return onPush((data) => {
      if (data.kind === "ready") void reload();
    });
  }, [reload]);
  const [importProblem, setImportProblem] = useState<string | null>(null);
  // The binder the next recording goes to: the default one until another is picked.
  const [next, setNext] = useState<string | null | undefined>(undefined);
  const defaultBinder = list?.defaultBinder ?? null;
  const goesTo = next === undefined ? defaultBinder : next;
  const nameOf = (id: string | null) =>
    (id && binders.find((binder) => binder.id === id)?.name) || TRANSCRIPTIONS;

  const [purchaseStore, setPurchaseStore] = useState<PhoneStore | null>(null);
  useEffect(() => {
    void loadStore().then(setPurchaseStore);
  }, []);
  // The plan a purchase just gave, until the account is read again.
  const [plan, setPlan] = useState<string | null>(null);
  // Plans and AI credits are sold through the App Store or Google Play, as the stores require.
  const purchases = usePurchases({
    server: storeServer,
    store: purchaseStore,
    bundleId: BUNDLE_ID,
    openLink,
    openAccountPage,
    onPlan: (bought) => {
      setPlan(bought);
      void reload();
    },
  });
  const shown = plan ? { ...account, plan } : account;

  /** Opens Transcribe, with what it was sent with before, if anything. */
  const openSend = (kept: PhoneRecording, from: Sending["from"]) => {
    // Another account's binder isn't this one's.
    const before = others(kept.id)
      ? undefined
      : sending.queue.find((entry) => entry.local === kept.id);
    setSendBinder(before ? before.details.binder : goesTo);
    setSendFor({ recording: kept, from });
  };
  /** Back from checking a transcript to the recordings, as they are now. */
  const closeCheck = () => {
    setChecking(null);
    void reload();
  };
  const sendNow = async (details: SendDetails) => {
    if (!sendFor) return;
    // Without a yes to Mistral, it stays on the phone, as with "Keep on this phone for now".
    if (!(await askAiConsent())) {
      setSendFor(null);
      setTab("recordings");
      return;
    }
    const { id } = sendFor.recording;
    if (others(id)) {
      // Sent here, it is this account's from now on, and nothing of the other's goes with it.
      sending.forget(id);
      setStored(owned(owners, id, account.id));
    }
    void sending.send(sendFor.recording, sendFor.from, details);
    setSendFor(null);
    setTab("recordings");
    haptic("success");
    toast(t("Sending your recording"));
    // The first send is the moment to ask about "A transcript is ready to check".
    void shouldAsk().then(setAsking, () => {});
  };
  const bringIn = async (file: File) => {
    setImportProblem(null);
    setImporting(0);
    try {
      const kept = await importFile(file, setImporting);
      if (!kept)
        setImportProblem(
          t(
            "This file can't be read as audio or video. Rapport takes .m4a, .mp3, .wav and .mp4.",
          ),
        );
      else {
        void recording.reload();
        openSend(kept, "files");
      }
    } catch (error) {
      setImportProblem(messageOf(error));
    } finally {
      setImporting(undefined);
    }
  };

  const pick = async (binder: string | null) => {
    if (picking === "send") {
      setSendBinder(binder);
      setPicking(null);
      return;
    }
    if (picking === "default") {
      await server.setDefaultBinder(binder);
      setList((current) => current && { ...current, defaultBinder: binder });
    } else setNext(binder);
    setPicking(null);
  };

  const recordings = list?.recordings ?? null;
  // One row for each recording: the account's once it arrived, the phone's when it has to be
  // sent again.
  const onPhone = [
    ...recording.onPhone.map((kept) => ({ kept, from: "recorder" as const })),
    ...recording.imported.map((kept) => ({ kept, from: "files" as const })),
  ]
    .map((one) => {
      // Another account's: what it was sent with there says nothing here.
      const held = others(one.kept.id);
      return {
        ...one,
        others: held,
        entry: held
          ? undefined
          : sending.queue.find((entry) => entry.local === one.kept.id),
      };
    })
    .filter(({ entry }) => !entry || !shownInAccount(entry, recordings))
    .sort((a, b) => b.kept.started - a.kept.started);
  const again = new Set(
    onPhone.flatMap(({ entry }) => (entry ? failedRemotes(entry) : [])),
  );
  /** Deletes a recording of another account from this phone. */
  const deleteOthers = async ({
    recording: kept,
    from,
  }: NonNullable<typeof othersOpen>) => {
    await (from === "files" ? removeImport(kept.id) : recorder.remove(kept.id));
    sending.forget(kept.id);
    await recording.reload();
    setOthersOpen(null);
    toast(t("Recording deleted"));
  };

  const waiting = useMemo(() => list?.recordings.filter(toCheck).length ?? 0, [list]);
  const tabs: Tab<PhoneTab>[] = [
    { id: "record", label: t("Record"), icon: <Mic aria-hidden /> },
    {
      id: "recordings",
      label: t("Recordings"),
      icon: <AudioLines aria-hidden />,
      badge: waiting,
    },
  ];

  const signOut = async () => {
    await forgetPhone(server).catch(() => {});
    await onSignOut();
  };

  return (
    <SupportProvider
      app="rapport"
      account={shown}
      plan={shown.plan}
      details={systemDetails(__APP_VERSION__, "desktop")}
      send={(message) => server.contactSupport(message)}
      openLink={openLink}
    >
      <UpgradeProvider
        onUpgrade={purchases.open}
        openLink={openLink}
        plan={shown.plan ?? null}
      >
        <Stack
          onBack={closeCheck}
          screens={[
            {
              key: "tabs",
              node: (
                <div className="phone-shell">
                  <div className="phone-top">
                    <PhoneHeader icon={<Mark />} place={APP_NAME}>
                      <HeaderButton
                        label={t("Settings")}
                        onClick={() => setSetting(true)}
                      >
                        <Avatar name={shown.name} photo={shown.image} size="sm" />
                      </HeaderButton>
                    </PhoneHeader>
                    {!(tab === "record" && recording.status.active) && (
                      <h1 className="phone-title">
                        {tab === "record" ? t("Record") : t("Recordings")}
                      </h1>
                    )}
                  </div>
                  <div className="phone-view">
                    {(recording.problem ?? importProblem) && (
                      <p className="phone-problem mx-5 mt-3" role="alert">
                        {recording.problem ?? importProblem}
                      </p>
                    )}
                    <TabViews
                      active={tab}
                      views={{
                        record: () =>
                          recording.status.active ? (
                            <Recording
                              status={recording.status}
                              levels={recording.levels}
                              onPause={() => {
                                haptic("light");
                                recording.pause();
                              }}
                              onResume={() => {
                                haptic("light");
                                recording.resume();
                              }}
                              onMark={() => {
                                haptic("light");
                                recording.mark();
                              }}
                              onLabel={recording.label}
                              stopping={recording.stopping}
                              onStop={() => {
                                haptic("medium");
                                void recording
                                  .stop()
                                  .then(
                                    (stopped) =>
                                      stopped && openSend(stopped, "recorder"),
                                  );
                              }}
                            />
                          ) : (
                            <PhoneRecord
                              binder={nameOf(goesTo)}
                              onPickBinder={() => setPicking("next")}
                              onRecord={
                                recording.available
                                  ? () => {
                                      haptic("medium");
                                      void recording.start();
                                    }
                                  : undefined
                              }
                              room={
                                recording.room === null
                                  ? undefined
                                  : roomLabel(recording.room)
                              }
                              onImport={
                                recording.available
                                  ? (file) => void bringIn(file)
                                  : undefined
                              }
                              importing={importing}
                            />
                          ),
                        recordings: () => (
                          <PhoneRecordings
                            recordings={
                              recordings?.filter((one) => !again.has(one.id)) ?? null
                            }
                            problem={problem}
                            onPhone={
                              onPhone.length > 0
                                ? onPhone.map(({ kept, from, entry, others: held }) => {
                                    const share = sending.progress[kept.id];
                                    const refused =
                                      entry &&
                                      (Boolean(entry.refused) ||
                                        failedRemotes(entry).length > 0);
                                    return (
                                      <LocalRow
                                        key={kept.id}
                                        recording={kept}
                                        binder={
                                          entry
                                            ? nameOf(entry.details.binder)
                                            : undefined
                                        }
                                        note={
                                          entry && noteOf(entry, share, sending.waiting)
                                        }
                                        progress={
                                          entry && share !== undefined
                                            ? sentPart(entry, share)
                                            : undefined
                                        }
                                        refused={refused}
                                        others={held}
                                        onOpen={() => {
                                          if (held)
                                            return setOthersOpen({
                                              recording: kept,
                                              from,
                                            });
                                          // On its way: it goes on by itself.
                                          if (entry && !refused) return;
                                          openSend(kept, from);
                                        }}
                                      />
                                    );
                                  })
                                : undefined
                            }
                            onOpen={(opened) => {
                              if (
                                opened.status === "done" ||
                                opened.status === "checked"
                              )
                                setChecking(opened);
                            }}
                          />
                        ),
                      }}
                    />
                  </div>
                  {/* While it records, the recording has the whole screen. */}
                  {!recording.status.active && (
                    <TabBar
                      tabs={tabs}
                      active={tab}
                      onSelect={(id) => {
                        setTab(id);
                        if (id === "recordings") {
                          void reload();
                          void recording.reload();
                        }
                      }}
                      label={t("Views")}
                    />
                  )}

                  {setting && (
                    <PhoneSettings
                      account={
                        <AccountCard
                          account={{ ...shown, photo: shown.image }}
                          plan={shown.plan}
                          loadUsage={() => server.usage()}
                          onManage={() => openAccountPage("/account")}
                          onUpgrade={purchases.open}
                          sellsInApp
                          openLink={openLink}
                          external
                          onSignOut={signOut}
                        />
                      }
                      plan={purchases.rows}
                      defaultBinder={nameOf(defaultBinder)}
                      onPickBinder={() => setPicking("default")}
                      recordings={
                        <>
                          <li>
                            <AiConsentRow use="recording" />
                          </li>
                          <li>
                            <div className="phone-row">
                              <span className="flex-1">
                                {t("Send over mobile data")}
                              </span>
                              <Switch
                                checked={sending.mobileData}
                                onChange={sending.setMobileData}
                                label={t("Send over mobile data")}
                              />
                            </div>
                          </li>
                          <li>
                            <div className="phone-row">
                              <span className="flex-1">
                                {t("Notify me when a transcript is ready")}
                              </span>
                              <Switch
                                checked={ready}
                                onChange={(on) => {
                                  setReadyShown(on);
                                  void setReady(server, on);
                                }}
                                label={t("Notify me when a transcript is ready")}
                              />
                            </div>
                          </li>
                          <li>
                            <div className="phone-row">
                              <span className="flex-1">{t("On this phone")}</span>
                              <span className="text-muted-foreground">
                                {onPhoneLine([
                                  ...recording.onPhone,
                                  ...recording.imported,
                                ])}
                              </span>
                            </div>
                          </li>
                        </>
                      }
                      recordingsNote={t(
                        "Mistral transcribes recordings in the EU. A recording leaves this phone once its transcript is ready.",
                      )}
                      usage={
                        list && list.minutes.limit > 0
                          ? t("{left} left", {
                              left: lengthOf(
                                Math.max(0, list.minutes.limit - list.minutes.used) *
                                  60,
                              ),
                            })
                          : undefined
                      }
                      version={__APP_VERSION__}
                      onClose={() => setSetting(false)}
                    />
                  )}

                  {sendFor && (
                    <PhoneSend
                      key={sendFor.recording.id}
                      recording={sendFor.recording}
                      list={list}
                      binder={sendBinder}
                      binderName={nameOf(sendBinder)}
                      details={
                        others(sendFor.recording.id)
                          ? undefined
                          : sending.queue.find(
                              (entry) => entry.local === sendFor.recording.id,
                            )?.details
                      }
                      onPickBinder={() => setPicking("send")}
                      lastIn={lastIn}
                      onSend={(details) => void sendNow(details)}
                      onKeep={() => {
                        setSendFor(null);
                        setTab("recordings");
                      }}
                      onUpgrade={() => {
                        setSendFor(null);
                        purchases.open("/account?plan=plus&interval=month#plan", {
                          title: t("Transcribing comes with Plus"),
                          sub: t(
                            "Your recording is kept on this phone. Send it once you have Plus or Pro.",
                          ),
                          lines: { plus: [hoursLine("plus")], pro: [hoursLine("pro")] },
                        });
                      }}
                    />
                  )}

                  {othersOpen && (
                    <OthersSheet
                      recording={othersOpen.recording}
                      onSend={() => {
                        setOthersOpen(null);
                        openSend(othersOpen.recording, othersOpen.from);
                      }}
                      onDelete={() => deleteOthers(othersOpen)}
                      onClose={() => setOthersOpen(null)}
                    />
                  )}

                  {picking && (
                    <BinderSheet
                      title={
                        picking === "default"
                          ? t("Default binder")
                          : picking === "send"
                            ? t("Binder")
                            : t("Goes to")
                      }
                      binders={binders}
                      chosen={
                        picking === "default"
                          ? defaultBinder
                          : picking === "send"
                            ? sendBinder
                            : goesTo
                      }
                      onPick={pick}
                      onClose={() => setPicking(null)}
                    />
                  )}
                  {asking && (
                    <PushAskSheet
                      app={APP_NAME}
                      title={t("Know when a transcript is ready")}
                      text={t(
                        "Rapport tells you when a transcript is ready to check, also while it's closed. The notification never shows the recording's name.",
                      )}
                      kinds={[{ label: t("A transcript is ready to check") }]}
                      onAllow={() => {
                        setAsking(false);
                        void answerAsk(true).then(() => registerPhone(server));
                      }}
                      onClose={() => {
                        setAsking(false);
                        void answerAsk(false);
                      }}
                    />
                  )}
                  {purchases.sheets}
                  <AiConsentSheet use="recording" openLink={openLink} />
                </div>
              ),
            },
            ...(checking
              ? [
                  {
                    key: `check:${checking.id}`,
                    node: (
                      <PhoneCheck
                        recording={checking}
                        server={server}
                        connect={connectPhone}
                        onBack={closeCheck}
                        onChange={(changed) => {
                          setChecking(changed);
                          setList(
                            (current) =>
                              current && {
                                ...current,
                                recordings: current.recordings.map((one) =>
                                  one.id === changed.id ? changed : one,
                                ),
                              },
                          );
                        }}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      </UpgradeProvider>
    </SupportProvider>
  );
}

/** What a plan gives for transcription: "1 AI credit a month: about 20 hours of transcription". */
const hoursLine = (plan: "plus" | "pro") =>
  tn(
    PLAN_CREDITS[plan],
    "{count} AI credit a month: about {hours} hours of transcription",
    "{count} AI credits a month: about {hours} hours of transcription",
    { hours: PLAN_CREDITS[plan] * CREDIT_EXAMPLES.transcriptionHours },
  );

/** What waits on the phone: "2 recordings · 41 MB", or "None". */
const onPhoneLine = (kept: PhoneRecording[]) => {
  if (!kept.length) return t("None");
  const bytes = kept.reduce(
    (sum, one) => sum + one.parts.reduce((total, part) => total + part.size, 0),
    0,
  );
  return `${tn(kept.length, "{count} recording", "{count} recordings")} · ${sizeOf(bytes)}`;
};

/** What last recording in a binder had, asked once per binder. */
const lastIn = (binder: string) => server.lastIn(binder);

/** What a recording on its way waits for, under its name. */
function noteOf(entry: Sending, share: number | undefined, waiting: Waiting): string {
  if (entry.refused) return t("Not sent: {problem}", { problem: entry.refused });
  if (failedRemotes(entry).length) return t("Couldn't transcribe. Tap to try again.");
  if (share !== undefined)
    return t("Sending, {percent}%", {
      percent: Math.floor(sentPart(entry, share) * 100),
    });
  if (arrived(entry)) return t("Sent");
  if (waiting === "allowed")
    return t("Waits until you turn on AI transcription in Settings");
  if (waiting === "wifi") return t("Waits for Wi-Fi");
  if (waiting === "connection") return t("Waits for a connection");
  if (entry.tries > 0) return t("The connection was lost. Trying again soon.");
  return t("Waiting to send");
}

/** The binders a recording can go to, with Transcriptions, which Rapport makes when needed. */
function BinderSheet({
  title,
  binders,
  chosen,
  onPick,
  onClose,
}: {
  title: string;
  binders: ServerProject[];
  chosen: string | null;
  onPick: (binder: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const choose = (binder: string | null) =>
    void onPick(binder).catch((error: unknown) => setProblem(messageOf(error)));
  // Transcriptions stands for the binder Rapport makes, until there is one.
  const made = binders.some((binder) => binder.name === TRANSCRIPTIONS);
  const options = [
    ...(made
      ? []
      : [{ id: null as string | null, name: t("A new Transcriptions binder") }]),
    ...binders.map((binder) => ({ id: binder.id as string | null, name: binder.name })),
  ];
  return (
    <Sheet title={title} onClose={onClose}>
      <ul className="phone-list">
        {options.map((option) => (
          <li key={option.id ?? ""}>
            <button
              type="button"
              className="phone-row"
              aria-pressed={option.id === chosen}
              onClick={() => choose(option.id)}
            >
              <span className="flex-1">{option.name}</span>
              {option.id === chosen && (
                <Check className="size-5 text-tint-foreground" aria-hidden />
              )}
            </button>
          </li>
        ))}
      </ul>
      {problem && (
        <p className="phone-problem mt-3" role="alert">
          {problem}
        </p>
      )}
    </Sheet>
  );
}

/** Rapport's side of the phone shell: its Rust sign-in and its server. */
const account = {
  signedIn: () => invoke<boolean>("account_signed_in"),
  me: () => server.me(),
  signIn: (create: boolean) =>
    invoke<Account>("account_sign_in", { create }).catch(fail),
  cancelSignIn: () => void invoke("account_cancel_sign_in"),
  signOut: () => invoke<void>("account_sign_out").catch(fail),
  minVersion: () => server.mobileMinVersion(),
};

export function Mobile() {
  return (
    <PhoneAccountApp
      name={APP_NAME}
      icon={<Mark className="size-7" />}
      loadingIcon={<Mark className="size-[22px]" />}
      version={__APP_VERSION__}
      account={account}
      openStore={openStore}
      words={{
        tagline: t("Record interviews and lectures, and get them back as transcripts."),
        accountLine: t("One Scholarkit account for Rapport, Binder and Cursive."),
        opening: t("Opening Rapport…"),
      }}
    >
      {({ account: signedIn, onSignOut }) => (
        // Anew for each account: what it shows of the phone's recordings depends on it.
        <OpenRapport key={signedIn.id} account={signedIn} onSignOut={onSignOut} />
      )}
    </PhoneAccountApp>
  );
}
