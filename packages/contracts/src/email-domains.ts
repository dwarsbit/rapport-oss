// The email domains a teacher lets in when a quiz asks for a student account.

import { z } from "zod";

/** The domain of an address a class lets in, as typed: "@student.example.edu" or without the @. */
export const emailDomain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((text) => text.replace(/^@/, ""))
  .pipe(
    z
      .string()
      .max(253)
      .regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/),
  );
export const EMAIL_DOMAINS_MOST = 10;

/** Whether an address is at one of the domains, or below one. Any address is when there are none. */
export function emailFits(email: string, domains: readonly string[]): boolean {
  if (domains.length === 0) return true;
  const at = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  return domains.some((domain) => at === domain || at.endsWith(`.${domain}`));
}
