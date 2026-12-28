/**
 * The degrees someone can choose when they set up a study plan, on the Scholarkit home and in
 * Waypoint. Degrees are names of their own, so each language has its list instead of a
 * translation: a French student looks for a Licence, a Spanish one for a Grado.
 */

export interface DegreeChoice {
  name: string;
  /** Its abbreviation, as people write it after a subject; empty when it has none. */
  short: string;
  /** How many years it normally takes. */
  years: number;
}

/** Degrees of one kind; each app has its own words for the kinds. */
export interface DegreeGroup {
  kind: "bachelor" | "master" | "more";
  degrees: DegreeChoice[];
}

const degree = (name: string, short: string, years: number): DegreeChoice => ({
  name,
  short,
  years,
});

const ENGLISH: DegreeGroup[] = [
  {
    kind: "bachelor",
    degrees: [
      degree("Bachelor of Arts", "BA", 4),
      degree("Bachelor of Science", "BSc", 4),
      degree("Bachelor of Engineering", "BEng", 4),
      degree("Bachelor of Laws", "LLB", 4),
      degree("Bachelor of Business Administration", "BBA", 4),
      degree("Bachelor of Education", "BEd", 4),
    ],
  },
  {
    kind: "master",
    degrees: [
      degree("Master of Arts", "MA", 2),
      degree("Master of Science", "MSc", 2),
      degree("Master of Engineering", "MEng", 2),
      degree("Master of Laws", "LLM", 2),
      degree("Master of Business Administration", "MBA", 2),
      degree("Master of Education", "MEd", 2),
    ],
  },
  {
    kind: "more",
    degrees: [
      degree("Associate degree", "", 2),
      degree("Doctor of Medicine", "MD", 6),
      degree("Doctor of Philosophy", "PhD", 4),
    ],
  },
];

const LISTS: Record<string, DegreeGroup[]> = {
  en: ENGLISH,
  // The Netherlands and Flanders use the English names.
  nl: [
    ...ENGLISH.slice(0, 2),
    {
      kind: "more",
      degrees: [
        degree("Associate degree", "", 2),
        degree("Doctor of Philosophy", "PhD", 4),
      ],
    },
  ],
  de: [
    {
      kind: "bachelor",
      degrees: [
        degree("Bachelor of Arts", "B.A.", 3),
        degree("Bachelor of Science", "B.Sc.", 3),
        degree("Bachelor of Engineering", "B.Eng.", 4),
        degree("Bachelor of Laws", "LL.B.", 3),
        degree("Bachelor of Education", "B.Ed.", 3),
      ],
    },
    {
      kind: "master",
      degrees: [
        degree("Master of Arts", "M.A.", 2),
        degree("Master of Science", "M.Sc.", 2),
        degree("Master of Engineering", "M.Eng.", 2),
        degree("Master of Laws", "LL.M.", 2),
        degree("Master of Education", "M.Ed.", 2),
      ],
    },
    {
      kind: "more",
      degrees: [
        degree("Staatsexamen", "", 6),
        degree("Diplom", "", 5),
        degree("Promotion", "", 4),
      ],
    },
  ],
  fr: [
    {
      kind: "bachelor",
      degrees: [
        degree("Licence", "", 3),
        degree("Bachelor universitaire de technologie", "BUT", 3),
        degree("Licence professionnelle", "", 3),
      ],
    },
    {
      kind: "master",
      degrees: [degree("Master", "", 2), degree("Diplôme d'ingénieur", "", 3)],
    },
    {
      kind: "more",
      degrees: [
        degree("Brevet de technicien supérieur", "BTS", 2),
        degree("Doctorat", "", 3),
      ],
    },
  ],
  es: [
    {
      kind: "bachelor",
      degrees: [degree("Grado", "", 4), degree("Doble grado", "", 5)],
    },
    {
      kind: "master",
      degrees: [degree("Máster universitario", "", 2), degree("Máster propio", "", 2)],
    },
    {
      kind: "more",
      degrees: [
        degree("Ciclo formativo de grado superior", "", 2),
        degree("Doctorado", "", 4),
      ],
    },
  ],
};

/** The degrees in a language, in groups. */
export const degreeGroups = (language: string): DegreeGroup[] =>
  LISTS[language] ?? ENGLISH;

export const degreeCalled = (
  name: string,
  language: string,
): DegreeChoice | undefined =>
  degreeGroups(language)
    .flatMap(({ degrees }) => degrees)
    .find((one) => one.name === name);

/** The value of the last row of each list, which opens a field for a name of one's own. */
export const OTHER = "other";

/** How many years a degree on none of the lists is taken to have. */
const USUAL_YEARS = 4;
/** The years after the usual ones, for a study that takes longer. */
const EXTRA_YEARS = 2;

/** How many years a degree has, and the last one to choose, with two extra years. */
export function degreeYears(name: string, language: string, chosen = "") {
  const usual = degreeCalled(name, language)?.years ?? USUAL_YEARS;
  // A year chosen before a shorter degree was stays on the list.
  return { usual, last: Math.max(usual + EXTRA_YEARS, Number(chosen) || 0) };
}
