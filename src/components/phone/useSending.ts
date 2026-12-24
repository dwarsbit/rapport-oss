import { useCallback, useEffect, useRef, useState } from "react";
import { ServerError } from "@scholarkit/editor/lib/account";
import { aiAllowed, useAiAllowed } from "@scholarkit/mobile";
import { messageOf } from "@scholarkit/editor/components/Dialog";
import { network, removeImport, uploadPart } from "@/lib/phone-send";
import {
  arrived,
  failedRemotes,
  loadQueue,
  partRequest,
  queued,
  refusedForGood,
  retryDelay,
  saveQueue,
  sentPart,
  transcribed,
  withFailures,
  type SendDetails,
  type Sending,
} from "@/lib/queue";
import { recorder, type PhoneRecording } from "@/lib/recorder";
import type { RapportServer, Recording } from "@/lib/server";

/** Where the choice to send over mobile data is kept: on unless turned off. */
const MOBILE_DATA = "rapport.mobile-data";
export const sendsOverMobileData = () => localStorage.getItem(MOBILE_DATA) !== "no";

/** Why nothing is sent right now, when the phone waits. */
export type Waiting = "allowed" | "connection" | "wifi" | null;

/**
 * Sends the recordings put on their way, one at a time, while the app is open: each part is made
 * on the server, then its audio streams up from the phone. A lost connection is tried again later,
 * longer each time; a refusal (no room left, a binder gone) waits until it is sent again by hand.
 * The recording leaves the phone once every part is transcribed. When that fails, it can be sent
 * again from the phone. A recording made with another account is held: it waits until this account
 * sends it as its own, or its own account signs in again.
 */
export function useSending({
  server,
  recordings,
  onSent,
  keptOnPhone,
  held,
}: {
  server: RapportServer;
  /** The account's recordings; null while they load. */
  recordings: Recording[] | null;
  /** A recording arrived: reads the account's list again, which has it now. */
  onSent: () => Promise<void>;
  /** Reads the recordings on this phone again: their ids, or null when they can't be read. */
  keptOnPhone: () => Promise<string[] | null>;
  /** Whether a recording on this phone was made with another account. */
  held: (local: string) => boolean;
}) {
  const [queue, setQueueState] = useState<Sending[]>(() => loadQueue());
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [waiting, setWaiting] = useState<Waiting>(null);
  const [mobileData, setMobileDataState] = useState(sendsOverMobileData);
  const current = useRef(queue);
  const running = useRef(false);
  const mobile = useRef(mobileData);
  const sent = useRef(onSent);
  const kept = useRef(keptOnPhone);
  const holds = useRef(held);
  /** The recordings whose transcripts are being looked at. */
  const settling = useRef(new Set<string>());
  useEffect(() => {
    sent.current = onSent;
    kept.current = keptOnPhone;
    holds.current = held;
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
          (one) =>
            !one.refused &&
            one.next <= Date.now() &&
            !arrived(one) &&
            !holds.current(one.local),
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
          // Its row stays until the account's list shows it, so it is never in neither.
          await sent.current();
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
  }, [sendOne, update]);

  /** Looks how an arrived recording's transcripts stand; its copy goes once they are all there. */
  const settle = useCallback(
    async (entry: Sending, listed: Recording[]) => {
      if (settling.current.has(entry.local)) return;
      settling.current.add(entry.local);
      try {
        const statuses = new Map(listed.map((one) => [one.id, one.status]));
        for (const { remote } of entry.parts) {
          if (!remote || statuses.has(remote)) continue;
          // The list was read before it arrived, or it was removed from the account.
          statuses.set(remote, (await server.recording(remote)).status);
        }
        const statusOf = (remote: string) => statuses.get(remote);
        if (transcribed(entry, statusOf)) {
          await (entry.from === "files"
            ? removeImport(entry.local)
            : recorder.remove(entry.local));
          // Still there: it stays on the list, or it would show as not sent yet.
          const left = await kept.current();
          if (left && !left.includes(entry.local))
            setQueue((list) => list.filter((one) => one.local !== entry.local));
        } else if (failedRemotes(withFailures(entry, statusOf)).length)
          update(entry.local, (before) => withFailures(before, statusOf));
      } catch (error) {
        // Not in the account any more: the phone has the only copy, to send again or not.
        if (error instanceof ServerError && error.status === 404)
          setQueue((list) => list.filter((one) => one.local !== entry.local));
        // Otherwise it is looked at again with the next list.
      } finally {
        settling.current.delete(entry.local);
      }
    },
    [server, setQueue, update],
  );
  useEffect(() => {
    if (!recordings) return;
    for (const entry of current.current)
      // Another account's list says nothing about a held one.
      if (arrived(entry) && !failedRemotes(entry).length && !holds.current(entry.local))
        void settle(entry, recordings);
  }, [queue, recordings, settle]);

  // Sends now, and again when a wait is over, the app is back in front or the phone is online.
  useEffect(() => {
    void run();
    const later = current.current
      .filter(
        (entry) =>
          !entry.refused && entry.next > Date.now() && !holds.current(entry.local),
      )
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
    /** Takes a recording off the list, as it was never put on its way. */
    forget: (local: string) =>
      setQueue((list) => list.filter((entry) => entry.local !== local)),
    /** Puts a recording on its way, or back on it with new details. */
    send: async (
      recording: PhoneRecording,
      from: Sending["from"],
      details: SendDetails,
    ) => {
      const before = find(recording.id);
      setQueue((list) => queued(list, recording, from, details));
      // The failed ones it replaces leave the account's list.
      const failed = before ? failedRemotes(before) : [];
      if (!failed.length) return;
      await Promise.all(failed.map((id) => server.remove(id).catch(() => {})));
      await sent.current();
    },
  };
}
