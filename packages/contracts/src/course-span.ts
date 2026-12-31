// The weeks a course runs, for "week 3 of 8". The days come from the teacher's study plan in
// Waypoint, whose packages/degree counts weeks the same way: from Monday to Sunday, the first one
// being the week the course starts in.

import { z } from "zod";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The first and the last day of a course, as YYYY-MM-DD. */
export const courseSpan = z.object({ starts: day, ends: day });
export type CourseSpan = z.infer<typeof courseSpan>;

const DAY_MS = 86_400_000;
const at = (value: string) => Date.parse(`${value}T00:00:00Z`);
const monday = (value: string) => {
  const time = at(value);
  return time - ((new Date(time).getUTCDay() + 6) % 7) * DAY_MS;
};

/** The week of a course a day falls in, 1 for the first; null before it starts and after it ends. */
export function courseWeek(span: CourseSpan, on: string): number | null {
  if (on < span.starts || on > span.ends) return null;
  return Math.round((monday(on) - monday(span.starts)) / (7 * DAY_MS)) + 1;
}

/** How many weeks a course has. */
export const courseWeeks = (span: CourseSpan): number =>
  courseWeek(span, span.ends) ?? 1;
