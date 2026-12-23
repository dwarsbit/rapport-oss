// What the texts and ids in a teacher's quizzes and assignments may hold.

import { z } from "zod";

/** Text the database can keep: no null characters or halves of an emoji. */
export const words = (most: number) =>
  z
    .string()
    .max(most)
    .refine((text) => !/\p{Surrogate}|\0/u.test(text), "This text can't be read.");

/** An id the app makes for a part of a quiz or an assignment. */
export const itemId = z.string().regex(/^[A-Za-z0-9_-]{1,24}$/);

/** The name of a quiz or an assignment. */
export const workTitle = words(200).trim().min(1);
