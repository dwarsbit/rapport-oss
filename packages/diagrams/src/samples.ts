import { newArrow, newShape, type Drawing, type Shape } from "./model";

/** A study design, for the tests and the demo. */
export function studyDesign(): Drawing {
  const say = (title: string, below = "") => [
    { text: title, bold: true },
    ...(below ? [{ text: `\n${below}` }] : []),
  ];
  const box = (
    x: number,
    y: number,
    width: number,
    height: number,
    style: Partial<Shape>,
    kind: Shape["kind"] = "rounded",
  ) => newShape(kind, { x, y, width, height }, style);
  const signed = box(150, 0, 220, 62, { text: say("Signed up", "n = 71") });
  const consent = box(
    170,
    100,
    180,
    84,
    { text: [{ text: "Consent?" }], color: "ochre" },
    "diamond",
  );
  const left = box(500, 111, 150, 62, {
    text: say("Left out", "n = 7"),
    color: "gray",
  });
  const paper = box(0, 250, 200, 62, {
    text: say("Read on paper", "n = 32"),
    color: "petrol",
  });
  const screen = box(320, 250, 200, 62, {
    text: say("Read on screen", "n = 32"),
    color: "rust",
  });
  const day = box(140, 400, 240, 62, {
    text: say("Test after one day", "Recall and transfer"),
  });
  const week = box(140, 500, 240, 62, {
    text: say("Test after one week", "Recall"),
    color: "plum",
  });
  return {
    items: [
      ...[signed, consent, left, paper, screen, day, week],
      newArrow({ shape: signed.id }, { shape: consent.id }),
      newArrow(
        { shape: consent.id },
        { shape: left.id },
        { text: [{ text: "Declined" }], lineStyle: "dashed" },
      ),
      newArrow({ shape: consent.id }, { shape: paper.id }),
      newArrow({ shape: consent.id }, { shape: screen.id }),
      newArrow({ shape: paper.id }, { shape: day.id, side: "top", at: 0.1667 }),
      newArrow({ shape: screen.id }, { shape: day.id, side: "top", at: 0.8333 }),
      newArrow({ shape: day.id }, { shape: week.id }),
    ],
  };
}
