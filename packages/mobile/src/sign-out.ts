import * as Y from "yjs";
import { ServerError, type AccountServer } from "@scholarkit/editor/lib/account";
import { closeCopies, flushCopies } from "./offline-connect";
import type { DocCache } from "./offline-store";
import type { PhoneProject } from "./PhoneApp";

/**
 * Signing out of a phone app: what the phone kept of the account's projects goes. Changes made
 * without a connection may be only on the phone, so they are sent first, and the projects whose
 * changes can't be sent are named before anything is cleared.
 */

/** What an app keeps on the phone for the account. */
export interface KeptCopies {
  /** The projects' documents. */
  docs: DocCache;
  server: Pick<AccountServer, "documentSync" | "documentUpdate">;
  /** Clears what else the app keeps: its files, its reminders. */
  clear?: () => Promise<void> | void;
}

/** Whether a copy holds changes the server's document lacks, and those changes. */
function unsent(
  copy: Y.Doc,
  theirs: { update: Uint8Array; stateVector: Uint8Array },
): Uint8Array | null {
  const mine = Y.encodeStateAsUpdate(copy, theirs.stateVector);
  const here = Y.decodeUpdate(mine);
  if (here.structs.length > 0) return mine;
  // Text only deleted here adds no structs: the server lacks it when both sets of deletions
  // together are more than its own. An update always carries its document's whole set.
  const there = Y.decodeUpdate(theirs.update).ds;
  const both = Y.mergeDeleteSets([there, here.ds]);
  return Y.equalDeleteSets(both, Y.mergeDeleteSets([there])) ? null : mine;
}

/**
 * Sends what the phone's copies have and the account lacks. Returns the projects for which that
 * didn't work. A project no longer in the account has nowhere to send changes to, and one the
 * person can only read has none.
 */
export async function sendCopies(
  { docs, server }: KeptCopies,
  projects: PhoneProject[],
): Promise<PhoneProject[]> {
  await flushCopies(docs);
  const kept = new Set(await docs.ids());
  const left: PhoneProject[] = [];
  let reachable = navigator.onLine !== false;
  for (const project of projects) {
    if (!kept.has(project.id) || project.writable === false) continue;
    if (!reachable) {
      left.push(project);
      continue;
    }
    const copy = new Y.Doc();
    try {
      const state = await docs.get(project.id);
      if (!state) continue;
      Y.applyUpdate(copy, state);
      const theirs = await server.documentSync(project.id, Y.encodeStateVector(copy));
      const changes = unsent(copy, theirs);
      if (changes) await server.documentUpdate(project.id, changes);
    } catch (error) {
      left.push(project);
      // Without a connection (status 0) the others would each wait for the same failure.
      if (!(error instanceof ServerError) || error.status === 0) reachable = false;
    } finally {
      copy.destroy();
    }
  }
  return left;
}

/** Settings of the phone rather than of the account: they stay for the next sign-in. */
const PHONE_SETTINGS =
  /^scholarkit\.language$|\.(theme|error-reports|reminders|push\.(asked|week))$/;

/** Clears everything the phone kept for the account, open projects included. */
export async function clearCopies({ docs, clear }: KeptCopies): Promise<void> {
  try {
    for (const key of Object.keys(localStorage))
      if (!PHONE_SETTINGS.test(key)) localStorage.removeItem(key);
  } catch {
    // Storage is off: nothing was kept there.
  }
  // Closed first, so an open project doesn't write its copy again.
  await closeCopies(docs);
  await docs.clear();
  await clear?.();
}
