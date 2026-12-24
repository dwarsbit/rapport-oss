// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { cropOf, inPicture, onSheet, wholeBox } from "./crop";
import { fromJson, isPicture, newPicture, newShape, toJson, type Shape } from "./model";
import { toPdf } from "./pdf";
import { drawingIn, toSvg } from "./picture";
import { readJpeg, shownPixels } from "./pixels";
import { sourceOf, withoutSource } from "./svg";
import { readFontsFromDisk } from "./test-fonts";

beforeAll(readFontsFromDisk);

/** A JPEG with only its header right: enough for all that never looks at the colors. */
const segment = (kind: number, ...bytes: number[]) => [
  0xff,
  kind,
  0,
  bytes.length + 2,
  ...bytes,
];
const frame = segment(0xc0, 8, 0, 30, 0, 40, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0);
const scan = [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9];
const jpegOf = (...segments: number[][]) =>
  new Uint8Array([0xff, 0xd8, ...segments.flat(), ...scan]);
const srcOf = (bytes: Uint8Array) =>
  `data:image/jpeg;base64,${btoa(String.fromCharCode(...bytes))}`;
const src = srcOf(jpegOf(frame));
const pixels = { src, width: 40, height: 30 };
const box = { x: 10, y: 20, width: 80, height: 60 };

describe("a picture in a drawing", () => {
  it("is in the file once, and comes back", async () => {
    const drawing = { items: [newPicture(pixels, box)] };
    const svg = await toSvg(drawing);
    expect(svg.split(src)).toHaveLength(2);
    expect(toJson(drawingIn(svg)!)).toBe(toJson(drawing));
    expect(sourceOf(svg)).toBe(toJson(drawing));
    const read = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(read.querySelector("parsererror")).toBeNull();
    expect(read.querySelector("image")!.getAttribute("width")).toBe("80");
    expect(withoutSource(svg)).toBe(await toSvg(drawing, { source: false }));
  });

  it("is kept once for all items that show it", () => {
    const one = newPicture(pixels, box);
    const other = newPicture(
      { ...pixels, crop: { x: 4, y: 5, width: 20, height: 15 } },
      box,
    );
    const json = toJson({ items: [one, other] });
    expect(json.split(src)).toHaveLength(2);
    expect(fromJson(json)!.items).toEqual([one, other]);
  });

  it("asks for the version that knows pictures, and others don't", () => {
    const version = (json: string) => (JSON.parse(json) as { version: number }).version;
    expect(version(toJson({ items: [newPicture(pixels, box)] }))).toBe(3);
    expect(version(toJson({ items: [newShape("pill", box)] }))).toBe(1);
  });

  it("goes together with shapes that need a later version", async () => {
    const picture = newPicture(pixels, box, { text: [{ text: "Pollen" }] });
    const drawing = { items: [picture, newShape("table", box)] };
    const svg = await toSvg(drawing);
    expect(JSON.parse(toJson(drawing))).toMatchObject({ version: 4 });
    expect(toJson(drawingIn(svg)!)).toBe(toJson(drawing));
  });

  it("is only pixels: nothing that is loaded or run", () => {
    const read = (own: object) => {
      const json = JSON.parse(toJson({ items: [newPicture(pixels, box)] })) as {
        items: { picture: object }[];
      };
      Object.assign(json.items[0]!.picture, own);
      return fromJson(JSON.stringify(json))!.items;
    };
    expect(read({})).toHaveLength(1);
    for (const bad of [
      "https://example.org/a.png",
      "data:image/svg+xml;base64,PHN2Zy8+",
      'data:image/png;base64,AAAA" onload="x',
      "data:image/png;base64,",
      "@nobody",
      "#nobody",
      7,
    ])
      expect(read({ src: bad })).toEqual([]);
    expect(read({ width: 0 })).toEqual([]);
    expect(read({ height: 1e9 })).toEqual([]);
  });

  it("keeps the crop inside the picture", () => {
    const cropped = (crop: object | null) => {
      const json = toJson({ items: [newPicture(pixels, box)] });
      const own = JSON.stringify(crop);
      const item = fromJson(json.replace('"width":40', `"crop":${own},"width":40`))!
        .items[0]!;
      return isPicture(item) ? item.picture.crop : undefined;
    };
    expect(cropped({ x: -5, y: 10, width: 20, height: 100 })).toEqual({
      x: 0,
      y: 10,
      width: 15,
      height: 20,
    });
    expect(cropped({ x: 0, y: 0, width: 40, height: 30 })).toBeNull();
    expect(cropped({ x: 50, y: 0, width: 5, height: 5 })).toBeNull();
    expect(cropped({ x: 1 })).toBeNull();
  });

  it("goes in a PDF as the JPEG it is", async () => {
    const pdf = new TextDecoder("latin1").decode(
      await toPdf({ items: [newPicture(pixels, box, { text: [{ text: "Bee" }] })] }),
    );
    expect(pdf).toContain("/Filter /DCTDecode");
    expect(pdf).toContain("/Width 40 /Height 30");
    expect(pdf).toMatch(/\/XObject << \/P1 \d+ 0 R >>/);
  });

  it("turns places on the sheet into its own pixels and back", () => {
    const shape = newPicture(
      { ...pixels, crop: { x: 10, y: 6, width: 20, height: 15 } },
      box,
    );
    expect(cropOf(shape.picture)).toEqual({ x: 10, y: 6, width: 20, height: 15 });
    expect(wholeBox(shape)).toEqual({ x: -30, y: -4, width: 160, height: 120 });
    expect(onSheet(shape, { x: 10, y: 6 })).toEqual({ x: 10, y: 20 });
    expect(inPicture(shape, onSheet(shape, { x: 17, y: 9 }))).toEqual({ x: 17, y: 9 });
  });

  it("without a crop needs no canvas", async () => {
    const canvas = vi.spyOn(document, "createElement");
    const shape: Shape = newPicture(pixels, box);
    const shown = await shownPixels({
      is: "picture",
      id: "a",
      picture: shape.picture!,
      whole: box,
      edge: [],
      radius: 8,
    });
    expect(shown).toEqual({ src, box, width: 40, height: 30 });
    expect(canvas).not.toHaveBeenCalled();
    canvas.mockRestore();
  });
});

describe("reading a JPEG", () => {
  const letters = (text: string) => [...text].map((char) => char.charCodeAt(0));
  const exif = (turn: number) =>
    segment(
      0xe1,
      ...letters("Exif\0\0MM"),
      ...[0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0],
    );

  it("finds its size and drops what a camera wrote", () => {
    const comment = segment(0xfe, ...letters("52.09 N, 5.12 E"));
    const read = readJpeg(jpegOf(exif(1), comment, frame))!;
    expect(read).toMatchObject({ width: 40, height: 30, parts: 3, plain: true });
    expect(read.bare).toEqual(jpegOf(frame));
  });

  it("knows one that has to be turned or has its own colors", () => {
    expect(readJpeg(jpegOf(exif(6), frame))!.plain).toBe(false);
    const profile = segment(0xe2, ...letters("ICC_PROFILE\0"), 1, 1);
    expect(readJpeg(jpegOf(profile, frame))!.plain).toBe(false);
  });

  it("refuses what isn't one", () => {
    expect(readJpeg(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(readJpeg(jpegOf())).toBeNull();
    expect(readJpeg(jpegOf(frame).slice(0, 12))).toBeNull();
  });
});
