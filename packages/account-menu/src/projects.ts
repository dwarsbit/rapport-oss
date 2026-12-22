/** What a list of projects needs of one: the server's ProjectInfo and each app's own type fit. */
export interface ListedProject {
  id: string;
  name: string;
  role: "owner" | "editor" | "commenter" | "viewer";
  owner: { id: string; name: string };
  /** The team the reader has the project through, when it isn't theirs and they weren't invited. */
  team?: { id: string; name: string };
  /** Where it was made. */
  source?: "desktop" | "linked" | "online";
  updatedAt: string;
}

/** The headings the list is cut into, newest first. */
export const DATE_GROUPS = ["today", "yesterday", "month", "older"] as const;
export type DateGroup = (typeof DATE_GROUPS)[number];

/**
 * A date's calendar day, counted in days, in UTC or in the time zone of whoever runs this. The
 * server renders in UTC; the browser then shows the reader's own days.
 */
function dayNumber(date: Date, utc: boolean): number {
  return utc
    ? Math.floor(date.getTime() / 86_400_000)
    : Math.floor(
        Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000,
      );
}

const month = (date: Date, utc: boolean) =>
  utc
    ? date.getUTCFullYear() * 12 + date.getUTCMonth()
    : date.getFullYear() * 12 + date.getMonth();

/** Which heading a project falls under, from when it last changed. */
export function dateGroup(updatedAt: Date, now: Date, utc: boolean): DateGroup {
  const days = dayNumber(now, utc) - dayNumber(updatedAt, utc);
  // A clock that runs behind the server's must not push today's work out of sight.
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return month(updatedAt, utc) === month(now, utc) ? "month" : "older";
}

/** The projects under their headings, each most recent first. Empty headings are left out. */
export function groupProjects<P extends ListedProject>(
  projects: readonly P[],
  now: Date,
  utc: boolean,
): { group: DateGroup; projects: P[] }[] {
  const sorted = [...projects].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );
  return DATE_GROUPS.map((group) => ({
    group,
    projects: sorted.filter(
      (p) => dateGroup(new Date(p.updatedAt), now, utc) === group,
    ),
  })).filter((g) => g.projects.length > 0);
}

/** Lowercase and without accents, so "resume" finds "Résumé". */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** The projects whose name holds every word of the search. */
export function searchProjects<P extends ListedProject>(
  projects: readonly P[],
  query: string,
): P[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return projects.filter((p) => {
    const name = fold(p.name);
    return words.every((word) => name.includes(word));
  });
}
