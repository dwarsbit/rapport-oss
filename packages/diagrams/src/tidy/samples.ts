import {
  holdsItems,
  isArrow,
  newArrow,
  newShape,
  type Arrow,
  type ColorName,
  type Drawing,
  type Shape,
  type ShapeKind,
} from "../model";
import { fitted } from "../shapes";

/** Messy drawings, for the tests. */

const shape = (
  kind: ShapeKind,
  x: number,
  y: number,
  text: string,
  color: ColorName = "white",
  size: [number, number] = [150, 52],
): Shape =>
  fitted(
    newShape(
      kind,
      { x, y, width: size[0], height: size[1] },
      { color, size: 13, text: [{ text }] },
    ),
  );
const arrow = (one: Shape, two: Shape, text = "", style: Partial<Arrow> = {}): Arrow =>
  newArrow(
    { shape: one.id },
    { shape: two.id },
    { size: 12, ...(text ? { text: [{ text }] } : {}), ...style },
  );

/** A flow chart as someone draws it: in the order of thinking. */
export function screening(): Drawing {
  const start = shape("pill", 60, 0, "New interview", "petrol", [140, 44]);
  const read = shape("rounded", 170, 110, "Read the transcript");
  const consent = shape("diamond", -90, 190, "Consent for quotes?", "ochre", [170, 90]);
  const ask = shape("rounded", -310, 330, "Ask the participant again");
  const code = shape("rounded", 230, 260, "Code each passage");
  const fits = shape("diamond", 60, 370, "Fits a known theme?", "ochre", [170, 90]);
  const add = shape("rounded", 330, 430, "Add it to the theme");
  const make = shape("rounded", -180, 500, "Make a new theme");
  const check = shape("rounded", 80, 590, "Second coder checks 20%");
  const agree = shape("diamond", 290, 560, "Agreement above 0.8?", "ochre", [180, 90]);
  const write = shape("pill", 10, 720, "Write up the themes", "plum", [170, 44]);
  const leave = shape("rounded", -330, 170, "Leave it out of the quotes", "gray");
  return {
    items: [
      start,
      read,
      consent,
      ask,
      code,
      fits,
      add,
      make,
      check,
      agree,
      write,
      leave,
      arrow(start, read),
      arrow(read, consent),
      arrow(consent, code, "Yes"),
      arrow(consent, ask, "No"),
      arrow(ask, leave),
      arrow(code, fits),
      arrow(fits, add, "Yes"),
      arrow(fits, make, "No"),
      arrow(add, check),
      arrow(make, check),
      arrow(check, agree),
      arrow(agree, write, "Yes"),
      arrow(agree, code, "No"),
    ],
  };
}

export function tree(): Drawing {
  const t = (x: number, y: number, text: string, color: ColorName = "white", w = 130) =>
    shape("rounded", x, y, text, color, [w, 44]);
  const root = t(260, 0, "Research designs", "raspberry", 160);
  const quant = t(20, 80, "Quantitative", "petrol");
  const qual = t(420, 130, "Qualitative", "plum");
  const mixed = t(600, 40, "Mixed methods", "ochre");
  const exp = t(-160, 190, "Experimental");
  const obs = t(60, 170, "Observational");
  const rct = t(-260, 270, "Randomized trial");
  const quasi = t(-90, 300, "Quasi-experiment");
  const cohort = t(60, 250, "Cohort");
  const cross = t(120, 340, "Cross-sectional");
  const cases = t(-10, 380, "Case-control");
  const ground = t(300, 230, "Grounded theory");
  const ethno = t(470, 220, "Ethnography");
  const pheno = t(380, 320, "Phenomenology");
  const seq = t(640, 160, "Sequential");
  const con = t(690, 240, "Convergent");
  return {
    items: [
      root,
      quant,
      qual,
      mixed,
      exp,
      obs,
      rct,
      quasi,
      cohort,
      cross,
      cases,
      ground,
      ethno,
      pheno,
      seq,
      con,
      ...(
        [
          [root, quant],
          [root, qual],
          [root, mixed],
          [quant, exp],
          [quant, obs],
          [exp, rct],
          [exp, quasi],
          [obs, cohort],
          [obs, cross],
          [obs, cases],
          [qual, ground],
          [qual, ethno],
          [qual, pheno],
          [mixed, seq],
          [mixed, con],
        ] as const
      ).map(([p, q]) => arrow(p, q, "", { endHead: "none" })),
    ],
  };
}

/** A large chart: rows of five, each one with an arrow to the next row, and some further. */
export function large(count: number): Drawing {
  const shapes = Array.from({ length: count }, (_, i) =>
    shape("rounded", ((i * 7) % 11) * 130, ((i * 5) % 17) * 90, `Step ${i + 1}`),
  );
  const arrows = shapes.flatMap((one, i) =>
    [i + 5, ...(i % 4 ? [] : [i + 11])].flatMap((to) =>
      shapes[to] ? [arrow(one, shapes[to])] : [],
    ),
  );
  return { items: [...shapes, ...arrows] };
}

/** Each shape a little out of place, the same way each time. */
export function shaken(drawing: Drawing, by = 30): Drawing {
  let seed = 7;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * by;
  return {
    items: drawing.items.map((item) =>
      isArrow(item) || holdsItems(item)
        ? item
        : { ...item, x: Math.round(item.x + next()), y: Math.round(item.y + next()) },
    ),
  };
}
