/**
 * Which account made each recording kept on this phone. A recording stays on the phone after
 * signing out, so none is ever lost. This keeps it with its account: when another account signs
 * in, the recording shows as recorded with another account and nothing is sent by itself, until
 * that account sends it or the first one signs in again.
 */

/** The account's id for each recording on the phone, by the recording's id there. */
export type Owners = Record<string, string>;

const KEY = "rapport.owners";

export function loadOwners(storage: Pick<Storage, "getItem"> = localStorage): Owners {
  try {
    const kept = JSON.parse(storage.getItem(KEY) ?? "{}") as unknown;
    if (!kept || typeof kept !== "object" || Array.isArray(kept)) return {};
    return Object.fromEntries(
      Object.entries(kept).filter(
        (pair): pair is [string, string] => typeof pair[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

export function saveOwners(
  owners: Owners,
  storage: Pick<Storage, "setItem"> = localStorage,
): void {
  storage.setItem(KEY, JSON.stringify(owners));
}

/** Whether another account than this one made the recording. One with no account kept isn't. */
export const isOthers = (owners: Owners, recording: string, account: string) =>
  owners[recording] !== undefined && owners[recording] !== account;

/** The recording given to an account: it made it, or sends it as its own. */
export const owned = (owners: Owners, recording: string, account: string): Owners =>
  owners[recording] === account ? owners : { ...owners, [recording]: account };

/**
 * The owners once the phone's recordings are read: one with no account kept is the signed-in
 * account's, as every recording from before this was kept, and one that left the phone is
 * forgotten. The same object when nothing changes.
 */
export function claimed(owners: Owners, onPhone: string[], account: string): Owners {
  const next = Object.fromEntries(
    onPhone.map((recording) => [recording, owners[recording] ?? account]),
  );
  const same =
    Object.keys(next).length === Object.keys(owners).length &&
    Object.entries(next).every(([recording, owner]) => owners[recording] === owner);
  return same ? owners : next;
}
