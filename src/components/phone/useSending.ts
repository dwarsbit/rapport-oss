import { useCallback, useEffect, useRef, useState } from "react";
import { ServerError } from "@scholarkit/editor/lib/account";
import { aiAllowed, useAiAllowed } from "@scholarkit/mobile";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { network, removeImport, uploadPart } from "@/lib/phone-send";
import {
  loadQueue,
  partRequest,
  queued,
  refusedForGood,
  retryDelay,
  saveQueue,
  sentPart,
  type SendDetails,
  type Sending,
} from "@/lib/queue";
import { recorder, type PhoneRecording } from "@/lib/recorder";
import type { RapportServer } from "@/lib/server";

/** Where the choice to send over mobile data is kept: on unless turned off. */
const MOBILE_DATA = "rapport.mobile-data";
export const sendsOverMobileData = () => localStorage.getItem(MOBILE_DATA) !== "no";

/** Why nothing is sent right now, when the phone waits. */
export type Waiting = "allowed" | "connection" | "wifi" | null;

/**
 * Sends the recordings put on their way, one at a time, while the app is open: each part is made
 * on the server, then its audio streams up from the phone. A lost connection is tried again later,
 * longer each time; a refusal (no room left, a binder gone) waits until it is sent again by hand.
 * Once every part has arrived, the recording leaves the phone.
 */
export function useSending({
  server,
  onSent,
}: {
  server: RapportServer;
  /** A recording arrived: the account's list has it now. */
  onSent: () => void;
}) {
  const [queue, setQueueState] = useState<Sending[]>(() => loadQueue());
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [waiting, setWaiting] = useState<Waiting>(null);
  const [mobileData, setMobileDataState] = useState(sendsOverMobileData);
  const current = useRef(queue);
  const running = useRef(false);
  const mobile = useRef(mobileData);
  const sent = useRef(onSent);
  useEffect(() => {
    sent.current = onSent;
  });
  const [wake, setWake] = useState(0);
  const allowed = useAiAllowed();

  const setQueue = useCallback((change: (list: Sending[]) => Sending[]) => {
    current.current = change(current.current);
    saveQueue(current.current);
    setQueueState(current.current);
  }, []);
  const update = useCallback(
    (local: string, change: (entry: Sending) => Sending) =>
      setQueue((list) =>
        list.map((entry) => (entry.local === local ? change(entry) : entry)),
      ),
    [setQueue],
  );
  const find = (local: string) =>
    current.current.find((entry) => entry.local === local);

  /** Sends every part of one recording not sent yet. */
  const sendOne = useCallback(
    async (local: string) => {
      let remade = false;
      for (let index = 0; ; index++) {
        const entry = find(local);
        if (!entry || index >= entry.parts.length) return;
        const part = entry.parts[index]!;
        if (part.sent) continue;
        let remote = part.remote;
        if (!remote) {
          const made = await server.create(partRequest(entry, index));
          remote = made.id;
          update(local, (before) => ({
            ...before,
            parts: before.parts.map((p, i) => (i === index ? { ...p, remote } : p)),
            // A new binder is made with the first part; the others go to it.
            details:
              before.details.newBinder && made.binder
                ? { ...before.details, binder: made.binder.id, newBinder: null }
                : before.details,
          }));
        }
        try {
          await uploadPart(remote, part, (share) =>
            setProgress((shown) => ({
              ...shown,
              [local]: sentPart(find(local) ?? entry, share),
            })),
          );
        } catch (error) {
          // The server forgot a recording whose audio didn't come within a day: make it again.
          if (error instanceof ServerError && error.status === 404 && !remade) {
            remade = true;
            update(local, (before) => ({
              ...before,
              parts: before.parts.map((p, i) =>
                i === index ? { ...p, remote: undefined } : p,
              ),
            }));
            index--;
            continue;
          }
          // Its audio arrived before: an answer lost on the way.
          if (!(error instanceof ServerError && error.status === 409)) throw error;
        }
        update(local, (before) => ({
          ...before,
          parts: before.parts.map((p, i) => (i === index ? { ...p, sent: true } : p)),
        }));
      }
    },
    [server, update],
  );

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      for (;;) {
        const entry = current.current.find(
          (one) => !one.refused && one.next <= Date.now(),
        );
        if (!entry) {
          setWaiting(null);
          return;
        }
        // Turned off in Settings after it was put on its way: it waits here.
        if (!aiAllowed()) return setWaiting("allowed");
        const net = await network().catch(() => ({ online: true, metered: false }));
        if (!net.online) return setWaiting("connection");
        if (net.metered && !mobile.current) return setWaiting("wifi");
        setWaiting(null);
        try {
          await sendOne(entry.local);
          await (
            entry.from === "files"
              ? removeImport(entry.local)
              : recorder.remove(entry.local)
          ).catch(() => {});
          setQueue((list) => list.filter((one) => one.local !== entry.local));
          sent.current();
        } catch (error) {
          const tries = entry.tries + 1;
          update(entry.local, (before) =>
            error instanceof ServerError && refusedForGood(error.status)
              ? { ...before, refused: messageOf(error) }
              : { ...before, tries, next: Date.now() + retryDelay(tries) },
          );
        } finally {
          setProgress(({ [entry.local]: _, ...rest }) => rest);
        }
      }
    } finally {
      running.current = false;
    }
  }, [sendOne, setQueue, update]);

  // Sends now, and again when a wait is over, the app is back in front or the phone is online.
  useEffect(() => {
    void run();
    const later = current.current
      .filter((entry) => !entry.refused && entry.next > Date.now())
      .map((entry) => entry.next);
    const again = () => setWake((n) => n + 1);
    const timer = later.length
      ? setTimeout(again, Math.max(0, Math.min(...later) - Date.now()) + 50)
      : undefined;
    // On mobile data with sending there turned off, look again now and then for Wi-Fi.
    const poll = waiting ? setInterval(again, 15_000) : undefined;
    const onVisible = () => document.visibilityState === "visible" && again();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", again);
    };
  }, [queue, run, wake, waiting, allowed]);

  return {
    queue,
    progress,
    waiting,
    mobileData,
    setMobileData: (on: boolean) => {
      localStorage.setItem(MOBILE_DATA, on ? "yes" : "no");
      mobile.current = on;
      setMobileDataState(on);
      setWake((n) => n + 1);
    },
    /** Puts a recording on its way, or back on it with new details. */
    send: (recording: PhoneRecording, from: Sending["from"], details: SendDetails) =>
      setQueue((list) => queued(list, recording, from, details)),
    /** Takes a recording off its way, as when it is removed from the phone. */
    drop: (local: string) =>
      setQueue((list) => list.filter((one) => one.local !== local)),
  };
}
