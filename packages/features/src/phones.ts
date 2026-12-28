import type { FeatureId } from "./registry";

/**
 * The features that phone apps have. App stores don't allow features that are there but hidden, so
 * the setting in the admin portal doesn't reach phones: this decides what a phone build has in it.
 * Add a feature in the first store version after it is shown to everyone.
 */
export const ON_PHONES: readonly FeatureId[] = [];
