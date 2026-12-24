import { beforeAll, describe, expect, it } from "vitest";
import { withoutHidden, replacedBy } from "./editor/crop";
import { labelAt, labelsOf, placeBeside, pushedApart, visibleLabels } from "./labels";
import {
  fromJson,
  newPicture,
  toJson,
  type Picture,
  type PictureShape,
  type Spot,
} from "./model";
import { toSvg, drawingIn } from "./picture";
import { boundsOf, shapeMarks } from "./scene";
import { textIn } from "./shapes";
import { readFontsFromDisk } from "./test-fonts";

beforeAll(readFontsFromDisk);

const PIXELS = "data:image/png;base64,AAAA";
const spot = (x: number, y: number, words: string, more: Partial<Spot> = {}): Spot => ({
  x,
  y,
  text: [{ text: words }],
  ...more,
});
/** 400 by 200 pixels, shown at half their size with its corner at 100, 100. */
const shape = (labels: Spot[], own: Partial<Picture> = {}): PictureShape =>
  newPicture(
    { src: PIXELS, width: 400, height: 200, labels, ...own },
    { x: 100, y: 100, width: 200, height: 100 },
    { size: 10 },
  );
const read = (picture: unknown) =>
  fromJson(
    JSON.stringify({
      version: 3,
      items: [{ id: "p", kind: "picture", x: 0, y: 0, width: 40, height: 20, picture }],
    }),
  )!.items[0] as PictureShape;

describe("labels beside a picture", () => {
  it("stand on the side of their spot, level with it", () => {
    const { labels } = labelsOf(shape([spot(40, 100, "Left"), spot(300, 40, "Right")]));
    const [left, right] = labels;
    expect(left!.spot).toEqual({ x: 120, y: 150 });
    expect(left!.words.x + left!.words.width).toBeCloseTo(72);
    expect(left!.words.y + left!.words.height / 2).toBeCloseTo(150);
    expect(left!.align).toBe("right");
    expect(right!.words.x).toBeCloseTo(328);
    expect(right!.words.y + right!.words.height / 2).toBeCloseTo(120);
  });

  it("never cover each other", () => {
    const { labels } = labelsOf(
      shape(Array.from({ length: 12 }, (_, i) => spot(10, 90 + i, `Label ${i}`))),
    );
    const tops = labels.map(({ words }) => words.y);
    tops.slice(1).forEach((top, i) => {
      expect(top - tops[i]!).toBeGreaterThanOrEqual(labels[0]!.words.height);
    });
  });

  it("move no further than they need to", () => {
    expect(
      pushedApart([
        { at: 0, length: 10 },
        { at: 100, length: 10 },
        { at: 100, length: 10 },
        { at: 104, length: 10 },
      ]),
    ).toEqual([0, 91.33333333333333, 101.33333333333333, 111.33333333333333]);
    expect(pushedApart([])).toEqual([]);
  });

  it("stay where someone put them, on any side, and the caption goes below them", () => {
    const words = { width: 40, height: 14 };
    const to = placeBeside(shape([]), { x: 180, y: 240 }, words);
    expect(to).toEqual({ side: "bottom", at: 0.4, off: 33 });
    const moved = shape([spot(40, 40, "Moved", { to })]);
    const [label] = labelsOf(moved).labels;
    expect(label!.words.y).toBeCloseTo(233);
    expect(label!.words.x + label!.words.width / 2).toBeCloseTo(180);
    expect(textIn(moved).box.y).toBeGreaterThan(label!.words.y + label!.words.height);
    // On the picture they would be hard to read.
    expect(placeBeside(shape([]), { x: 110, y: 150 }, words)).toMatchObject({
      side: "left",
      off: 8,
    });
  });
});

describe("numbers and words on a picture", () => {
  it("count the labels that show, with a list between the picture and its caption", () => {
    const own = shape(
      [spot(10, 10, "Cropped away"), spot(250, 100, "One"), spot(300, 100, "Two")],
      { show: "numbers", crop: { x: 200, y: 0, width: 200, height: 200 } },
    );
    expect(visibleLabels(own)).toEqual([1, 2]);
    const { labels, bottom } = labelsOf(own);
    expect(labels.map(({ number, index }) => [number, index])).toEqual([
      [1, 1],
      [2, 2],
    ]);
    expect(labels[0]!.words.y).toBeGreaterThan(200);
    expect(labels[1]!.words.x).toBeGreaterThan(labels[0]!.words.x);
    expect(textIn(own).box.y).toBe(bottom + 8);
  });

  it("start another row when the list is wider than the picture", () => {
    const { labels } = labelsOf(
      shape(
        ["One long name", "Another long name", "A third long name"].map((name, i) =>
          spot(50 * i, 50, name),
        ),
        { show: "numbers" },
      ),
    );
    expect(new Set(labels.map(({ words }) => words.x)).size).toBe(1);
    expect(new Set(labels.map(({ words }) => words.y)).size).toBe(3);
  });

  it("keep words on the picture", () => {
    const own = shape([spot(0, 0, "In a corner")], { show: "words" });
    const { words } = labelsOf(own).labels[0]!;
    expect(words.x).toBeGreaterThan(100);
    expect(words.y).toBeGreaterThan(100);
    expect(labelAt(own, { x: words.x + 2, y: words.y + 2 }, 0)).toEqual({
      index: 0,
      part: "spot",
    });
  });

  it("leave out a spot in the corner of a circle", () => {
    const crop = { x: 0, y: 0, width: 200, height: 200 };
    const own = shape([spot(5, 5, "Corner"), spot(100, 5, "Top")], {
      crop,
      mask: "circle",
    });
    expect(visibleLabels(own)).toEqual([1]);
  });
});

describe("a labeled picture", () => {
  it("takes the room of its labels and its letter", () => {
    const own = shape([spot(10, 100, "A label")], { letter: "a" });
    const bounds = boundsOf(own, new Map());
    expect(bounds.x).toBeLessThan(72);
    expect(bounds.x + bounds.width).toBe(300);
    const bold = shapeMarks(own).filter(
      (mark) => mark.is === "text" && mark.of === "sign",
    );
    expect(bold).toHaveLength(1);
  });

  it("comes back from its file with everything about it", async () => {
    const own = shape(
      [
        spot(10, 100, "A “label” & 'more'", {
          to: { side: "right", at: 0.1234, off: 12 },
        }),
        { x: 20, y: 30, text: [{ text: "p", italic: true }, { text: " < .05" }] },
      ],
      { letter: "a", description: 'Bees > "pollen"\non <clover>', show: "words" },
    );
    const drawing = { items: [own] };
    const svg = await toSvg(drawing);
    expect(drawingIn(svg)).toEqual(drawing);
    expect(svg).toContain(
      'aria-label="Bees &gt; &quot;pollen&quot;\non &lt;clover&gt;"',
    );
  });

  it("has only fields that say something in its file", () => {
    expect(toJson({ items: [shape([])] })).not.toMatch(
      /labels|letter|description|show|mask|crop/,
    );
  });

  it("drops what isn't as the format says", () => {
    const own = read({
      src: PIXELS,
      width: 400,
      height: 200,
      show: "sideways",
      letter: "a very long one",
      description: 7,
      labels: [
        { x: 1, y: 1, text: "Good", to: { side: "up", at: 1, off: 1 } },
        { x: 1, y: 1, text: "Far", to: { side: "left", at: 99, off: -5 } },
        { x: 401, y: 1, text: "Outside" },
        { x: 1, y: 1, text: "" },
        "no label",
      ],
    });
    expect(own.picture).toMatchObject({
      show: "lines",
      letter: "a very l",
      description: "",
    });
    expect(own.picture.labels).toEqual([
      { x: 1, y: 1, text: [{ text: "Good" }] },
      { x: 1, y: 1, text: [{ text: "Far" }], to: { side: "left", at: 2, off: 0 } },
    ]);
  });

  it("keeps its labels on another picture, at the same part of it", () => {
    const next = replacedBy(shape([spot(100, 100, "Here")]), {
      src: PIXELS,
      width: 100,
      height: 400,
    });
    expect(next.picture.labels[0]).toMatchObject({ x: 25, y: 200 });
  });

  it("loses the labels on a part that is deleted only when it had any", async () => {
    const own = shape([spot(100, 100, "Here")]);
    expect((await withoutHidden(own)).picture).toEqual(own.picture);
  });
});
