import { useEffect, useRef } from "react";

/**
 * Activation: the apps tell the server once an account took the app's first real step (POST
 * /api/activation, through AccountServer.reportActivation), for the activation numbers on the
 * admins' Insights page. Only the app's name goes: never a title or any text.
 */

/**
 * Calls `reach` once when `count` climbs to `goal` or past it while the screen is open. The
 * count when it first shows (not null) is where it starts: a binder that opens with 20 items,
 * such as the sample or one shared with you, doesn't count until one is added. Null while the
 * count isn't known yet.
 */
export function useGrowthGoal(
  count: number | null,
  goal: number,
  reach: (() => void) | undefined,
) {
  const start = useRef<number | null>(null);
  const done = useRef(false);
  const latest = useRef(reach);
  useEffect(() => {
    latest.current = reach;
  });
  useEffect(() => {
    if (count === null || done.current) return;
    if (start.current === null) {
      start.current = count;
      return;
    }
    if (count > start.current && count >= goal) {
      done.current = true;
      latest.current?.();
    }
  }, [count, goal]);
}

/** The most places a device remembers per app: more than any goal needs. */
const KEEP = 20;

const storageKey = (app: string) => `scholarkit.activation.${app}`;

/**
 * Remembers on this device that the person wrote in `place`, such as a page, and answers how
 * many places it remembers for the app, this one included. Without storage, only this one.
 */
export function rememberWritten(app: string, place: string): number {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(app)) ?? "[]");
    const places = Array.isArray(stored)
      ? stored.filter((one): one is string => typeof one === "string")
      : [];
    if (!places.includes(place)) places.push(place);
    localStorage.setItem(storageKey(app), JSON.stringify(places.slice(-KEEP)));
    return places.length;
  } catch {
    return 1;
  }
}
