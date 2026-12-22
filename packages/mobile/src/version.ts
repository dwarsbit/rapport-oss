/**
 * The oldest phone app version the server still works with. Stores keep old versions in use
 * for weeks, so the API stays backward compatible; when it can't, the server raises the minimum
 * (`GET /api/mobile/min-version`) and older apps ask to be updated.
 */

/** Whether `version` comes before `min`; both are x.y.z. Anything unreadable counts as not older. */
export function isOlder(version: string, min: string): boolean {
  const parse = (value: string) => value.split("-")[0]!.split(".").map(Number);
  const a = parse(version);
  const b = parse(min);
  if ([...a, ...b].some((part) => !Number.isInteger(part) || part < 0)) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/**
 * Whether this app is too old for the server. Without an answer (offline, an older server) it
 * isn't: the app works from its copies and asks again next time.
 */
export async function needsUpdate(
  version: string,
  minVersion: () => Promise<string>,
): Promise<boolean> {
  try {
    return isOlder(version, await minVersion());
  } catch {
    return false;
  }
}
