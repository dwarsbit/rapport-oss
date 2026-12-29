/**
 * The features that aren't for everyone yet. Each has one setting in the admin portal (Features),
 * kept by the server (apps/api/src/features.ts): hidden, for testers or for everyone. A new one
 * starts hidden. docs/feature-flags.md says how to add one, and how to take it out.
 */
const FEATURES = {
  formula: {
    name: "Formula",
    about: "The math app, and formulas in Cursive and Polemic",
    app: "formula",
  },
  chart: {
    name: "Chart",
    about: "The chart app, and charts in Cursive, Polemic and Binder",
    app: "chart",
  },
  "chart-tests": {
    name: "Tests in Chart",
    about: "Statistical tests beside a chart, and Check numbers in Cursive and Polemic",
    app: "chart",
    needs: "chart",
  },
  molecule: {
    name: "Molecule",
    about:
      "The app for chemical structures, and molecules in Cursive, Polemic and Binder",
    app: "molecule",
  },
  "protected-sites": {
    name: "Protected sites",
    about: "Cursive sites that need a password, or a place on a list of people",
    app: "cursive",
  },
  "nested-sites": {
    name: "Sites below a site",
    about:
      "A Cursive site as a landing page or front page, with other sites below it, and the overview of sites in the account",
    app: "cursive",
  },
  "worked-questions": {
    name: "New kinds of questions",
    about:
      "Proofs, automata, worked solutions, charts, molecules and diagrams in Primer, and drills",
    app: "primer",
  },
  "linked-sources": {
    name: "Sources from other binders",
    about: "Sources in several binders that stay in step, and From in Binder's lists",
    app: "binder",
  },
  "concept-authors": {
    name: "Concepts by author",
    about:
      "Authors in Binder's sidebar, their vocabulary, and a concept compared between them",
    app: "binder",
  },
  debate: {
    name: "Debate view",
    about:
      "Who responds to whom in a binder's sources, as a tab of Authors, and responses in the reader",
    app: "binder",
    needs: "concept-authors",
  },
} as const satisfies Record<string, FeatureEntry>;

interface FeatureEntry {
  /** What the admin portal calls it, in English like the rest of the portal. */
  name: string;
  about: string;
  /** The app whose icon stands beside it. */
  app: FeatureApp;
  /** A feature this one can't do without: it is never shown further than that one. */
  needs?: string;
}

export type FeatureApp =
  "binder" | "cursive" | "formula" | "chart" | "molecule" | "primer";
export type FeatureId = keyof typeof FEATURES;

export interface Feature extends FeatureEntry {
  id: FeatureId;
  needs?: FeatureId;
}

export const features: readonly Feature[] = Object.entries(FEATURES).map(
  ([id, entry]) => ({ id: id as FeatureId, ...entry }),
);

export const featureOf = (id: string): Feature | undefined =>
  features.find((feature) => feature.id === id);

/** Who sees a feature, from nobody to everyone, signed out too. */
export const FEATURE_STATES = ["hidden", "testers", "everyone"] as const;
export type FeatureState = (typeof FEATURE_STATES)[number];

const lowest = (a: FeatureState, b: FeatureState): FeatureState =>
  FEATURE_STATES.indexOf(a) < FEATURE_STATES.indexOf(b) ? a : b;

/** Who really sees it: its own setting, or that of the feature it needs if that reaches fewer. */
export function shownState(
  id: FeatureId,
  settingOf: (id: FeatureId) => FeatureState,
): FeatureState {
  const needs = featureOf(id)?.needs;
  return needs ? lowest(settingOf(id), shownState(needs, settingOf)) : settingOf(id);
}
