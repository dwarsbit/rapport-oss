// @vitest-environment happy-dom
import { unzlibSync } from "fflate";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  newShape,
  textOf,
  toJson,
  type Drawing,
  type ShapeKind,
  type Turn,
} from "./model";
import { PALETTE } from "./paint";
import { toPdf } from "./pdf";
import { drawingIn, inDark, toSvg } from "./picture";
import { pngScale } from "./png";
import { readFontsFromDisk } from "./test-fonts";
import { studyDesign } from "./samples";
import { shapesOf } from "./scene";
import {
  diagramName,
  diagramSize,
  hasSource,
  isDiagramPath,
  sourceOf,
  withoutSource,
} from "./svg";
import { readFont } from "./ttf";

beforeAll(readFontsFromDisk);

const tricky: Drawing = {
  items: [
    newShape(
      "rectangle",
      { x: 0, y: 0, width: 200, height: 60 },
      { text: [{ text: `it's <b>"A" & 'B'</b> &lt; η` }] },
    ),
  ],
};

describe("a diagram's file", () => {
  it("is a picture with the drawing inside", async () => {
    const svg = await toSvg(tricky);
    expect(hasSource(svg)).toBe(true);
    expect(sourceOf(svg)).toBe(toJson(tricky));
    expect(toJson(drawingIn(svg)!)).toBe(toJson(tricky));
    expect(diagramSize(svg)).toEqual({ width: 210, height: 70 });
    const read = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(read.querySelector("parsererror")).toBeNull();
    expect(read.documentElement.getAttribute("data-figure")).toBe(toJson(tricky));
    expect(read.querySelector("text")!.textContent).toBe(
      `it's <b>"A" & 'B'</b> &lt; η`,
    );
  });

  it("keeps the drawing when another program writes the quotes anew", async () => {
    const svg = (await toSvg(tricky)).replace(
      / data-figure='([^']*)'/,
      (_, value: string) => ` data-figure="${value.replaceAll('"', "&#x22;")}"`,
    );
    expect(sourceOf(svg)).toBe(toJson(tricky));
  });

  it("can be only the picture", async () => {
    const svg = await toSvg(tricky, { source: false });
    expect(hasSource(svg)).toBe(false);
    expect(withoutSource(await toSvg(tricky))).toBe(svg);
    expect(drawingIn(svg)).toBeNull();
  });

  it("has its fonts, with only the letters it uses", async () => {
    const svg = await toSvg(studyDesign());
    const fonts = [...svg.matchAll(/base64,([^)]*)\)/g)].map(([, data]) =>
      readFont(Uint8Array.from(atob(data!), (char) => char.charCodeAt(0))),
    );
    expect(fonts).toHaveLength(2);
    const written = new Set(
      [...shapesOf(studyDesign()).values()].flatMap(({ text }) => [...textOf(text)]),
    );
    for (const font of fonts)
      for (const code of font.glyphs.keys())
        expect(written.has(String.fromCodePoint(code)) || code === 68).toBe(true);
    expect(svg.length).toBeLessThan(30_000);
  });

  it("puts small letters above and below the others", async () => {
    const box = { x: 0, y: 0, width: 100, height: 40 };
    const text = [
      { text: "x" },
      { text: "1", small: "down" as const },
      { text: "2", small: "up" as const },
    ];
    const svg = await toSvg({ items: [newShape("rectangle", box, { text })] });
    const read = new DOMParser().parseFromString(svg, "image/svg+xml");
    const [x, low, high] = [...read.querySelectorAll("text")].map((one) => ({
      y: Number(one.getAttribute("y")),
      size: Number(one.getAttribute("font-size")),
      text: one.textContent,
    }));
    expect([x!.text, low!.text, high!.text]).toEqual(["x", "1", "2"]);
    expect(low!.size).toBe(9.8);
    expect(low!.y).toBeGreaterThan(x!.y);
    expect(high!.y).toBeLessThan(x!.y);
  });

  it("turns text along with its shape", async () => {
    const box = { x: 0, y: 0, width: 40, height: 100 };
    const said = async (turn: Turn, kind: ShapeKind = "chevron") => {
      const shape = newShape(kind, box, { text: [{ text: "Up" }], turn });
      return /<text[^>]*>/.exec(await toSvg({ items: [shape] }))![0];
    };
    // Its line goes through the middle, and the letters stand a little beside it.
    expect(await said(90)).toMatch(/rotate\(90 15\.1 41\./);
    expect(await said(270)).toMatch(/rotate\(270 24\.9 58\./);
    for (const level of [await said(180), await said(90, "brace")])
      expect(level).not.toContain("rotate");
  });

  it("has a dark version with the same fonts", async () => {
    const svg = await toSvg(studyDesign());
    const dark = (await inDark(svg))!;
    expect(dark.includes(PALETTE.white.dark[0])).toBe(true);
    expect(svg.includes(PALETTE.white.dark[0])).toBe(false);
    expect(dark.match(/@font-face/g)).toHaveLength(2);
    expect(hasSource(dark)).toBe(false);
    expect(await inDark("<svg/>")).toBeNull();
  });
});

// There is no canvas here: two pixels stand for the picture.
vi.mock("./png", async (original) => ({
  ...(await original<typeof import("./png")>()),
  toCanvas: async () => ({
    width: 2,
    height: 1,
    getContext: () => ({
      getImageData: () => ({
        data: new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]),
      }),
    }),
  }),
}));

describe("rows and columns", () => {
  const run = (text: string) => [{ text }];
  const box = { x: 0, y: 0, width: 240, height: 60 };
  const table = newShape("table", box);
  const cells = [
    [run("Age"), run("SD")],
    [run("21.4"), []],
  ];
  const items = [{ ...table, grid: { ...table.grid!, cells } }];

  it("have the text of every cell in a picture and a PDF", async () => {
    const svg = await toSvg({ items });
    for (const word of ["Age", "SD", "21.4"]) expect(svg).toContain(`>${word}<`);
    expect(await toPdf({ items })).toBeInstanceOf(Uint8Array);
  });

  it("have lines around the headings only when you ask for it", async () => {
    const lines = async (lines: "all" | "rows" | "head") => {
      const [shape] = items;
      const drawing = { items: [{ ...shape!, grid: { ...shape!.grid, lines } }] };
      return (await toSvg(drawing)).match(/<path/g)!.length;
    };
    expect(await lines("all")).toBeGreaterThan(await lines("rows"));
  });
});

describe("a PDF", () => {
  it("is as large as the drawing, and holds its text and fonts", async () => {
    const bytes = await toPdf(tricky);
    const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
    expect(text).toMatch(/^%PDF-1\.7/);
    expect(text).toContain("/MediaBox [0 0 157.5 52.5]");
    expect(text).toContain("+DMSans-Regular");
    expect(text).toContain("+Arimo-Regular");
    // The table at the end names where each object starts.
    const table = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(table, table + 4)).toBe("xref");
    const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n/gm)];
    starts.forEach(([, start], i) =>
      expect(text.slice(Number(start)).startsWith(`${i + 1} 0 obj`)).toBe(true),
    );
    const at = text.indexOf("stream\n", text.indexOf("4 0 obj")) + 7;
    const page = String.fromCharCode(
      ...unzlibSync(bytes.subarray(at, text.indexOf("\nendstream", at))),
    );
    expect(page).toMatch(/Tj/);
  });

  it("holds a picture when our fonts can't write the text", async () => {
    const [shape] = tricky.items;
    const bytes = await toPdf({ items: [{ ...shape!, text: [{ text: "研究" }] }] });
    const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
    expect(text).toContain("/Width 2 /Height 1");
    expect(text).toContain("/MediaBox [0 0 157.5 52.5]");
    const at = text.indexOf("stream\n", text.indexOf("5 0 obj")) + 7;
    const end = text.indexOf("\nendstream", at);
    expect([...unzlibSync(bytes.subarray(at, end))]).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

it("knows a diagram by its name", () => {
  expect(isDiagramPath("attachments/Study design.figure.svg")).toBe(true);
  expect(isDiagramPath("attachments/chart.svg")).toBe(false);
  expect(diagramName("attachments/Study design.figure.SVG")).toBe("Study design");
});

it("makes a PNG that every browser can draw", () => {
  expect(pngScale(400, 300)).toBe(3);
  expect(pngScale(4096, 100)).toBe(2);
  expect(pngScale(8000, 8000)).toBeLessThan(1);
});
