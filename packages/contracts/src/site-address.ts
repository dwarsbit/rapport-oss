import { z } from "zod";

/** A site's address below SITES_URL, without the @: "<username>/<slug>". */
export const siteAddress = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]\/[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/);

/** A page's address in a site, as site_page.path has it: "" for the home page. */
export const sitePagePath = z
  .string()
  .max(600)
  .regex(/^(?:[^/\s][^\s]*)?$/, "Not a page of a site");
