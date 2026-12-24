import { t } from "@scholarkit/i18n";
import {
  newArrow,
  newShape,
  tidyText,
  type Arrow,
  type Color,
  type Drawing,
  type End,
  type Grid,
  type Gridded,
  type Item,
  type Run,
  type Shape,
  type ShapeKind,
  type Side,
} from "./model";
import { fitted } from "./shapes";
import { withKey } from "./grid";

/**
 * Diagrams to start from. Their words stay English, as in most papers and in the guidelines they
 * follow; everything around them is translated.
 */
export interface Template {
  id: string;
  name: () => string;
  about: () => string;
  /** Versions of it to choose from, the usual one first. */
  versions?: { label: () => string; options: readonly (() => string)[] };
  draw: (version: number) => Drawing;
}

/* ---------- Writing them down ---------- */

const plain = (text: string): Run => ({ text });
const bold = (text: string): Run => ({ text, bold: true });
const italic = (text: string): Run => ({ text, italic: true });
const index = (text: string): Run => ({ text, small: "down" });

/** A shape, high enough for its text. */
const shape = (
  [x, y, width, height]: readonly [number, number, number, number],
  text: readonly Run[],
  style: Partial<Shape> = {},
  kind: ShapeKind = "rounded",
): Shape =>
  fitted(
    newShape(
      kind,
      { x, y, width, height },
      { size: 13, ...style, text: tidyText(text) },
    ),
  );
const on = ({ id }: Shape, side: Side, at?: number): End =>
  at === undefined ? { shape: id, side } : { shape: id, side, at };
const arrow = (from: End, to: End, style: Partial<Arrow> = {}): Arrow =>
  newArrow(from, to, { size: 12, ...style });
const straight = (from: End, to: End, text: readonly Run[] = []): Arrow =>
  arrow(from, to, { route: "straight", text: [...text] });

/** A shape with rows and columns, high enough for its cells. */
const rows = (
  kind: "lanes" | "class" | "entity",
  [x, y]: readonly [number, number],
  text: readonly Run[],
  grid: Partial<Grid> & Pick<Grid, "columns" | "rows" | "cells">,
  color: Color,
): Gridded => {
  const width = grid.columns.reduce((all, one) => all + one, 0);
  const usual = newShape(kind, { x, y, width, height: 1 }, { color, text: [...text] });
  const all = { ...usual.grid!, ...grid };
  const height = all.title + all.rows.reduce((sum, one) => sum + one, 0);
  return fitted({ ...usual, height, grid: all }) as Gridded;
};

const lowest = (shapes: readonly Shape[]) =>
  Math.max(...shapes.map(({ y, height }) => y + height));

/* ---------- Flows of people and papers ---------- */

/** A number to fill in. Its parts stay on one line. */
const COUNT = " (n\u00a0=\u00a0…)";
const counted = (title: string, lines: readonly string[] = []): Run[] => [
  bold(title),
  plain(COUNT + lines.map((line) => `\n${line}${COUNT}`).join("")),
];
/** What a list is about, without a number of its own. */
const listed = (title: string, lines: readonly string[]): Run[] => [
  bold(title),
  plain(lines.map((line) => `\n${line}${COUNT}`).join("")),
];

const PHASE_WIDTH = 104;
/** The name of a phase at the left, as high as what is in it. */
const phase = (name: string, shapes: readonly Shape[]): Shape => {
  const y = Math.min(...shapes.map((one) => one.y));
  return shape(
    [0, y, PHASE_WIDTH, lowest(shapes) - y],
    [bold(name)],
    { color: "gray", lineWidth: 0, size: 12 },
    "rectangle",
  );
};

/** The flow diagram of the CONSORT 2025 statement, for two groups or more. */
function participantFlow(groups: number): Drawing {
  const [left, width, gap] = [PHASE_WIDTH + 24, 270, 24];
  const middle = left + (groups * width + (groups - 1) * gap) / 2;
  const list = { align: "left", size: 12 } as const;

  const assessed = shape(
    [middle - 120, 0, 240, 40],
    counted("Assessed for eligibility"),
  );
  const excluded = shape(
    [middle + 36, 62, 260, 80],
    counted("Excluded", [
      "Not meeting inclusion criteria",
      "Declined to participate",
      "Other reasons",
    ]),
    list,
  );
  const randomized = shape(
    [middle - 120, lowest([excluded]) + 22, 240, 40],
    counted("Randomized"),
  );
  const items: Item[] = [
    phase("Enrollment", [assessed, randomized]),
    assessed,
    excluded,
    randomized,
    straight(on(assessed, "bottom"), on(randomized, "top")),
    arrow(on(assessed, "bottom"), on(excluded, "left")),
  ];

  const rows: readonly [string, (group: string) => Run[]][] = [
    [
      "Allocation",
      (group) =>
        counted(`Allocated to intervention ${group}`, [
          "Received allocated intervention",
          "Did not receive allocated intervention (give reasons)",
        ]),
    ],
    [
      "Follow-up",
      () => [
        plain(
          `Lost to follow-up for primary outcome (give reasons)${COUNT}\nDiscontinued intervention (give reasons)${COUNT}`,
        ),
      ],
    ],
    [
      "Analysis",
      () =>
        counted("Analyzed for primary outcome", [
          "Excluded from analysis (give reasons)",
        ]),
    ],
  ];
  let above = [randomized];
  for (const [name, says] of rows) {
    const y = lowest(above) + 44;
    const row = Array.from({ length: groups }, (_, i) =>
      shape([left + i * (width + gap), y, width, 40], says("ABCD"[i]!), list),
    );
    items.push(phase(name, row), ...row);
    row.forEach((one, i) => {
      const from = above[i];
      items.push(
        above.length === groups && from
          ? straight(on(from, "bottom"), on(one, "top"))
          : arrow(on(randomized, "bottom"), on(one, "top")),
      );
    });
    above = row;
  }
  return { items };
}

/** The flow diagram of the PRISMA 2020 statement for a new review. */
function literatureSelection(others: boolean): Drawing {
  const left = PHASE_WIDTH + 24;
  const [main, gap] = [250, 28];
  /** How wide what leaves the flow is: at the right, only short lines do. */
  const [side, shorter] = [344, 230];
  const list = { align: "left", size: 12 } as const;
  const title = (x: number, width: number, text: string) =>
    shape(
      [x, 0, width, 30],
      [bold(text)],
      { color: "ochre", size: 12, lineWidth: 1 },
      "rectangle",
    );
  const items: Item[] = [];
  /** Rows of a box and what leaves the flow there, from the same height in both columns. */
  const pair = (x: number, y: number, says: Run[], out: Run[], width = side) => {
    const one = shape([x, y, main, 30], says, list);
    const other = shape([x + main + gap, y, width, 30], out, list);
    items.push(
      one,
      other,
      straight(on(one, "right"), on(other, "left", one.height / 2 / other.height)),
    );
    return one;
  };
  const REPORTS = [
    [counted("Reports sought for retrieval"), counted("Reports not retrieved")],
    [
      counted("Reports assessed for eligibility"),
      listed("Reports excluded", ["Reason 1", "Reason 2", "Reason 3"]),
    ],
  ] as const;

  const found = listed("Records identified from", ["Databases", "Registers"]);
  const removed = listed("Records removed before screening", [
    "Duplicate records removed",
    "Records marked as ineligible by automation tools",
    "Records removed for other reasons",
  ]);
  const top = 48;
  const identified = shape([left, top, main, 84], found, list);
  const taken = shape([left + main + gap, top, side, 84], removed, list);
  items.push(identified, taken, straight(on(identified, "right"), on(taken, "left")));

  let y = lowest([identified, taken]) + 36;
  const rows = [
    [counted("Records screened"), counted("Records excluded")] as const,
    ...REPORTS,
  ];
  const heights: number[] = [];
  const flow = [identified];
  for (const [says, out] of rows) {
    const one = pair(left, y, says, out);
    items.push(straight(on(flow.at(-1)!, "bottom"), on(one, "top")));
    flow.push(one);
    heights.push(y);
    y += 62;
  }
  const last = flow.at(-1)!;
  const bottom = Math.max(
    ...items.map((one) => (one.kind === "arrow" ? 0 : one.y + one.height)),
  );
  const included = shape(
    [left, bottom + 32, main, 48],
    [
      ...counted("Studies included in review"),
      plain("\n"),
      ...counted("Reports of included studies"),
    ],
    list,
  );
  items.push(
    included,
    straight(on(last, "bottom"), on(included, "top")),
    title(
      left,
      main + gap + side,
      "Identification of studies via databases and registers",
    ),
    phase("Identification", [identified, taken]),
    phase("Screening", [flow[1]!, { ...last, height: bottom - last.y }]),
    phase("Included", [included]),
  );
  if (!others) return { items };

  const x = left + main + gap + side + 40;
  const elsewhere = shape(
    [x, top, main, 84],
    listed("Records identified from", [
      "Websites",
      "Organizations",
      "Citation searching",
    ]),
    list,
  );
  items.push(
    elsewhere,
    title(x, main + gap + shorter, "Identification of studies via other methods"),
  );
  let from = elsewhere;
  REPORTS.forEach(([says, out], i) => {
    const one = pair(x, heights[i + 1]!, says, out, shorter);
    items.push(straight(on(from, "bottom"), on(one, "top")));
    from = one;
  });
  items.push(arrow(on(from, "bottom"), on(included, "right")));
  return { items };
}

/* ---------- Models ---------- */

function mediation(): Drawing {
  const x = shape([0, 150, 150, 56], [bold("Predictor"), italic("\nX")], {
    color: "petrol",
  });
  const m = shape([215, 0, 150, 56], [bold("Mediator"), italic("\nM")], {
    color: "ochre",
  });
  const y = shape([430, 150, 150, 56], [bold("Outcome"), italic("\nY")], {
    color: "plum",
  });
  return {
    items: [
      x,
      m,
      y,
      straight(on(x, "top"), on(m, "left"), [italic("a")]),
      straight(on(m, "right"), on(y, "top"), [italic("b")]),
      straight(on(x, "right"), on(y, "left"), [italic("c′")]),
      shape(
        [224, 222, 40, 20],
        [plain("Indirect effect = "), italic("ab")],
        {},
        "text",
      ),
    ],
  };
}

function moderation(): Drawing {
  const cause = (y: number, name: string, letter: string, color: Color) =>
    shape([0, y, 170, 50], [bold(`${name}  `), italic(letter)], { color });
  const causes = [
    cause(0, "Predictor", "X", "petrol"),
    cause(80, "Moderator", "W", "ochre"),
    cause(160, "Interaction", "X × W", "gray"),
  ];
  const y = shape([400, 80, 150, 50], [bold("Outcome  "), italic("Y")], {
    color: "plum",
  });
  return {
    items: [
      ...causes,
      y,
      ...causes.map((one, i) => ({
        ...straight(on(one, "right"), on(y, "left", (i + 1) / 4), [
          italic("b"),
          index(String(i + 1)),
        ]),
        labelAt: 0.4,
      })),
    ],
  };
}

/** Two latent variables, each measured by three variables. */
function pathModel(): Drawing {
  const items: Item[] = [];
  const thin = { lineWidth: 1, size: 11 } as const;
  const factor = (x: number, name: string, color: Color, first: number) => {
    const latent = shape([x, 172, 160, 76], [bold(name)], { color }, "ellipse");
    items.push(latent);
    const [letter, error] = first === 1 ? ["x", "δ"] : ["y", "ε"];
    for (let i = 0; i < 3; i++) {
      const seen = shape(
        [x - 34 + i * 82, 44, 64, 36],
        [italic(letter!), index(String(i + 1))],
        {},
        "rectangle",
      );
      const rest = shape(
        [x - 18 + i * 82, -14, 32, 32],
        [italic(error!), index(String(i + 1))],
        thin,
        "ellipse",
      );
      items.push(
        seen,
        rest,
        straight(on(latent, "top"), on(seen, "bottom"), [
          italic("λ"),
          index(String(first + i)),
        ]),
        { ...straight(on(rest, "bottom"), on(seen, "top")), lineWidth: 1 },
      );
    }
    return latent;
  };
  const one = factor(34, "Predictor", "petrol", 1);
  const two = factor(374, "Outcome", "plum", 4);
  const rest = shape([580, 193, 34, 34], [italic("ζ")], thin, "ellipse");
  items.push(rest, straight(on(one, "right"), on(two, "left"), [italic("β")]), {
    ...straight(on(rest, "left"), on(two, "right")),
    lineWidth: 1,
  });
  return { items };
}

function causalDiagram(): Drawing {
  const node = (x: number, y: number, name: string, color: Color) =>
    shape([x, y, 130, 44], [bold(name)], { color }, "pill");
  const confounder = node(200, 0, "Confounder", "ochre");
  const exposure = node(0, 110, "Exposure", "petrol");
  const mediator = node(200, 110, "Mediator", "white");
  const outcome = node(400, 110, "Outcome", "plum");
  const collider = node(200, 220, "Collider", "gray");
  return {
    items: [
      ...[confounder, exposure, mediator, outcome, collider],
      straight(on(confounder, "left"), on(exposure, "top")),
      straight(on(confounder, "right"), on(outcome, "top")),
      straight(on(exposure, "right"), on(mediator, "left")),
      straight(on(mediator, "right"), on(outcome, "left")),
      straight(on(exposure, "bottom"), on(collider, "left")),
      straight(on(outcome, "bottom"), on(collider, "right")),
    ],
  };
}

function conceptMap(): Drawing {
  const idea = (x: number, y: number, name: string, color: Color, width = 136) =>
    shape([x, y, width, 44], [bold(name)], { color });
  const main = idea(212, 0, "Main concept", "raspberry", 156);
  const links = ["includes", "depends on", "leads to"];
  const concepts = links.map((_, i) => idea(i * 222, 110, "Concept", "slate"));
  const examples = links.map((_, i) => idea(i * 222, 220, "Example", "white"));
  return {
    items: [
      ...[main, ...concepts, ...examples],
      ...concepts.map((one, i) =>
        straight(on(main, "bottom", 0.2 + i * 0.3), on(one, "top"), [plain(links[i]!)]),
      ),
      ...examples.map((one, i) =>
        straight(on(concepts[i]!, "bottom"), on(one, "top"), [plain("such as")]),
      ),
      {
        ...straight(on(concepts[1]!, "right"), on(concepts[2]!, "left"), [
          plain("shapes"),
        ]),
        lineStyle: "dashed",
      },
    ],
  };
}

function logicModel(): Drawing {
  const columns: readonly [string, string, Color][] = [
    ["Inputs", "Staff, time, money", "gray"],
    ["Activities", "What the program does", "petrol"],
    ["Outputs", "What it delivers", "moss"],
    ["Outcomes", "What changes for people", "ochre"],
    ["Impact", "What changes in the end", "plum"],
  ];
  const boxes = columns.map(([name, about, color], i) =>
    shape([i * 164, 0, 136, 96], [bold(name), plain(`\n${about}`)], { color }),
  );
  const below = { size: 12, lineStyle: "dashed" } as const;
  return {
    items: [
      ...boxes,
      ...boxes
        .slice(1)
        .map((one, i) => straight(on(boxes[i]!, "right"), on(one, "left"))),
      shape([164, 128, 300, 36], [plain("Assumptions")], below),
      shape([492, 128, 300, 36], [plain("External factors")], below),
    ],
  };
}

/** Who does what in a study, from the ad to the data. */
function lanes(): Drawing {
  const people: readonly [string, number][] = [
    ["Participant", 100],
    ["Researcher", 136],
    ["Assistant", 100],
  ];
  const sheet = rows(
    "lanes",
    [0, 0],
    [bold("Testing one participant")],
    {
      title: 28,
      columns: [36, 724],
      rows: people.map(([, height]) => height),
      cells: people.map(([name]) => [[bold(name)], []]),
    },
    "slate",
  );
  const says = (
    at: readonly [number, number, number, number],
    text: string,
    kind: ShapeKind = "rounded",
    color: Color = "white",
  ) => shape(at, [plain(text)], { color }, kind);
  const start = says([60, 56, 116, 44], "Answers the ad", "pill", "petrol");
  const signs = says([222, 46, 116, 64], "Signs the consent form", "document");
  const does = says([444, 54, 124, 48], "Does both tasks");
  const paid = says([612, 56, 116, 44], "Gets paid", "pill", "petrol");
  const checks = says([60, 176, 116, 48], "Checks the criteria");
  const fits = says([222, 158, 116, 84], "Fits?", "diamond", "ochre");
  const thanks = says([388, 178, 116, 44], "Says thanks", "pill", "gray");
  const stores = says([616, 162, 108, 76], "Stores the data", "cylinder", "plum");
  const runs = says([444, 290, 124, 48], "Runs the session");
  return {
    items: [
      ...[sheet, start, signs, does, paid, checks, fits, thanks, stores, runs],
      arrow(on(start, "bottom"), on(checks, "top")),
      arrow(on(checks, "right"), on(fits, "left")),
      arrow(on(fits, "top"), on(signs, "bottom"), {
        text: [plain("Yes")],
        labelAt: 0.35,
      }),
      arrow(on(fits, "right"), on(thanks, "left"), { text: [plain("No")] }),
      arrow(on(signs, "right"), on(does, "left")),
      arrow(on(does, "right"), on(paid, "left")),
      arrow(on(runs, "top", 0.7), on(does, "bottom", 0.7), { startHead: "filled" }),
      arrow(on(runs, "right"), on(stores, "bottom")),
    ],
  };
}

function classDiagram(): Drawing {
  const made = (
    at: readonly [number, number, number],
    name: readonly Run[],
    attributes: string,
    methods: string,
    color: Color = "white",
  ) =>
    rows(
      "class",
      [at[0], at[1]],
      name,
      {
        columns: [at[2]],
        rows: [1, 1],
        cells: [attributes, methods].map((text) => [[plain(text)]]),
      },
      color,
    );
  const experiment = made(
    [0, 10, 180],
    [bold("Experiment")],
    "title: string\nconditions: string[]",
    "+ assign(p: Participant)",
  );
  const task = made(
    [330, 0, 180],
    [italic("«abstract»\n"), { text: "Task", bold: true, italic: true }],
    "minutes: number",
    "+ start()\n+ score(): number",
    "ochre",
  );
  const person = made(
    [0, 200, 180],
    [bold("Participant")],
    "code: string\nage: number",
    "+ consent(): boolean",
    "petrol",
  );
  const reading = made([240, 212, 160], [bold("Reading")], "text: string", "+ score()");
  const recall = made(
    [440, 212, 160],
    [bold("Recall")],
    "words: string[]",
    "+ score()",
  );
  const is = (one: Shape, at: number) =>
    arrow(on(one, "top"), on(task, "bottom", at), { endHead: "triangle" });
  return {
    items: [
      ...[experiment, task, person, reading, recall],
      arrow(on(experiment, "right"), on(task, "left"), {
        startHead: "diamond",
        endHead: "none",
        text: [plain("1..*")],
      }),
      arrow(on(experiment, "bottom"), on(person, "top"), {
        startHead: "diamondOpen",
        endHead: "none",
        text: [plain("0..*")],
      }),
      is(reading, 0.5),
      is(recall, 0.5),
    ],
  };
}

function sequenceDiagram(): Drawing {
  const height = 288;
  const lines = ["Student", "Quiz page", "Database"].map((name, i) =>
    shape([i * 180, 0, 116, height], [plain(name)], { color: "petrol" }, "lifeline"),
  );
  const says = (from: number, to: number, y: number, text: string, back = false) =>
    arrow(
      on(lines[from]!, from < to ? "right" : "left", y / height),
      on(lines[to]!, from < to ? "left" : "right", y / height),
      {
        text: [plain(text)],
        ...(back ? { lineStyle: "dashed", endHead: "open" } : {}),
      },
    );
  return {
    items: [
      ...lines,
      says(0, 1, 76, "answers"),
      says(1, 2, 122, "save"),
      says(2, 1, 168, "saved", true),
      says(1, 0, 214, "score", true),
    ],
  };
}

function databaseModel(): Drawing {
  const table = (
    at: readonly [number, number],
    name: string,
    color: Color,
    fields: readonly (readonly [name: string, type: string, key?: "PK" | "FK"])[],
  ) => {
    const made = rows(
      "entity",
      at,
      [bold(name)],
      {
        columns: [38, 104, 74],
        rows: fields.map(() => 26),
        cells: fields.map(([field, type]) => [[], [plain(field)], [italic(type)]]),
      },
      color,
    );
    return fields.reduce(
      (all, [, , key], row) => (key ? withKey(all, row, key) : all),
      made,
    );
  };
  const participant = table([0, 0], "participant", "petrol", [
    ["id", "integer", "PK"],
    ["code", "text"],
    ["age", "integer"],
    ["condition", "text"],
  ]);
  const session = table([300, 0], "session", "ochre", [
    ["id", "integer", "PK"],
    ["participant_id", "integer", "FK"],
    ["started_at", "date"],
  ]);
  const item = table([0, 196], "item", "plum", [
    ["id", "integer", "PK"],
    ["question", "text"],
    ["scale", "text"],
  ]);
  const response = table([300, 170], "response", "raspberry", [
    ["id", "integer", "PK"],
    ["session_id", "integer", "FK"],
    ["item_id", "integer", "FK"],
    ["answer", "text"],
  ]);
  const field = (one: Shape, side: Side, row: number): End => ({
    shape: one.id,
    row,
    side,
  });
  const many = { startHead: "one", endHead: "zeroMany" } as const;
  return {
    items: [
      ...[participant, session, item, response],
      arrow(field(participant, "right", 0), field(session, "left", 1), {
        ...many,
        endHead: "oneMany",
      }),
      arrow(field(session, "right", 0), field(response, "right", 1), many),
      arrow(field(item, "right", 0), field(response, "left", 2), many),
    ],
  };
}

export const TEMPLATES: readonly Template[] = [
  {
    id: "participant-flow",
    name: () => t("Participant flow"),
    about: () => t("CONSORT 2025, for trials"),
    versions: {
      label: () => t("Groups"),
      options: [() => t("2 groups"), () => t("3 groups"), () => t("4 groups")],
    },
    draw: (version) => participantFlow(version + 2),
  },
  {
    id: "literature-selection",
    name: () => t("Literature selection"),
    about: () => t("PRISMA 2020, for reviews"),
    versions: {
      label: () => t("Sources"),
      options: [() => t("Databases"), () => t("All sources")],
    },
    draw: (version) => literatureSelection(version === 1),
  },
  {
    id: "mediation",
    name: () => t("Mediation"),
    about: () => t("An effect through a third variable"),
    draw: mediation,
  },
  {
    id: "moderation",
    name: () => t("Moderation"),
    about: () => t("An effect that depends on another"),
    draw: moderation,
  },
  {
    id: "path-model",
    name: () => t("Path model"),
    about: () => t("With latent variables"),
    draw: pathModel,
  },
  {
    id: "causal-diagram",
    name: () => t("Causal diagram"),
    about: () => t("Confounder, mediator and collider"),
    draw: causalDiagram,
  },
  {
    id: "concept-map",
    name: () => t("Concept map"),
    about: () => t("Concepts and how they relate"),
    draw: conceptMap,
  },
  {
    id: "logic-model",
    name: () => t("Logic model"),
    about: () => t("From inputs to impact"),
    draw: logicModel,
  },
  {
    id: "lanes",
    name: () => t("Procedure in lanes"),
    about: () => t("Who does what, and when"),
    draw: lanes,
  },
  {
    id: "class-diagram",
    name: () => t("Class diagram"),
    about: () => t("Classes and relations, in UML"),
    draw: classDiagram,
  },
  {
    id: "sequence-diagram",
    name: () => t("Sequence diagram"),
    about: () => t("Messages in order, in UML"),
    draw: sequenceDiagram,
  },
  {
    id: "database-model",
    name: () => t("Database model"),
    about: () => t("Tables, keys and relations"),
    draw: databaseModel,
  },
];
