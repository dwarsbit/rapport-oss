// @vitest-environment happy-dom
import { deflateSync, zlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { isArrow, isShape, textOf, type Arrow, type Shape } from "../model";
import { base64 } from "../picture";
import { readDrawio, withPictures } from "./index";
import type { Page } from "./page";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

const model = (cells: string, more = "") =>
  `<mxGraphModel${more}><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;
const file = (...pages: [name: string, content: string][]) =>
  `<mxfile>${pages.map(([name, content]) => `<diagram name="${name}">${content}</diagram>`).join("")}</mxfile>`;
const packed = (xml: string) => base64(deflateSync(bytesOf(encodeURIComponent(xml))));

type At = readonly [x: number, y: number, width: number, height: number];
const shape = (id: string, value: string, style: string, at: At, parent = "1") =>
  `<mxCell id="${id}" value="${escaped(value)}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${at[0]}" y="${at[1]}" width="${at[2]}" height="${at[3]}" as="geometry"/></mxCell>`;
const arrow = (id: string, ends: string, style = "", inside = "", value = "") =>
  `<mxCell id="${id}" value="${escaped(value)}" style="${style}" edge="1" parent="1" ${ends}><mxGeometry relative="1" as="geometry">${inside}</mxGeometry></mxCell>`;

const read = (cells: string, more = ""): Page =>
  readDrawio(bytesOf(file(["Page-1", model(cells, more)])))!.pages[0]!;
const shapes = ({ drawing }: Page): Shape[] => drawing.items.filter(isShape);
const arrows = ({ drawing }: Page): Arrow[] => drawing.items.filter(isArrow);
const counts = ({ differences }: Page) =>
  Object.fromEntries(differences.map(({ what, count }) => [what, count]));

const A = shape("a", "One", "rounded=0;html=1;", [0, 0, 120, 60]);
const B = shape("b", "Two", "rounded=0;html=1;", [0, 200, 120, 60]);
const ORTHOGONAL = "edgeStyle=orthogonalEdgeStyle;";

describe("a .drawio file", () => {
  it("has its pages, plain or packed", () => {
    const { pages, damaged } = readDrawio(
      bytesOf(
        file(["Études", model(A)], ["Packed", packed(model(A + B))], ["Bad", "%%%"]),
      ),
    )!;
    expect(pages.map(({ name }) => name)).toEqual(["Études", "Packed"]);
    expect(pages.map(({ drawing }) => drawing.items.length)).toEqual([1, 2]);
    expect(damaged).toBe(1);
  });

  it("can be a page alone, or be inside an SVG", () => {
    const svg = (content: string) =>
      `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" content="${content}"><g/></svg>`;
    const whole = file(["One", model(A)]);
    for (const source of [
      model(A),
      svg(escaped(whole)),
      svg(encodeURIComponent(whole)),
    ])
      expect(readDrawio(bytesOf(source))?.pages[0]?.drawing.items).toHaveLength(1);
  });

  it("can be inside a PNG", () => {
    const part = (kind: string, held: Uint8Array) => {
      const bytes = new Uint8Array(12 + held.length);
      new DataView(bytes.buffer).setUint32(0, held.length);
      bytes.set(bytesOf(kind), 4);
      bytes.set(held, 8);
      return [...bytes];
    };
    const png = (...parts: number[][]) =>
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...parts.flat()]);
    const header = part("IHDR", new Uint8Array(13));
    const text = encodeURIComponent(file(["One", model(A)]));
    const plain = part("tEXt", bytesOf(`mxfile\0${text}`));
    const small = part(
      "zTXt",
      Uint8Array.from([...bytesOf("mxfile\0\0"), ...zlibSync(bytesOf(text))]),
    );
    for (const inside of [plain, small])
      expect(readDrawio(png(header, inside))?.pages).toHaveLength(1);
    expect(readDrawio(png(header, part("tEXt", bytesOf("Title\0Cat"))))).toBeNull();
    expect(readDrawio(png(header, plain.slice(0, 30)))).toBeNull();
  });

  it("is told apart from other files", () => {
    for (const source of [
      "",
      "Words",
      "<svg/>",
      "<html/>",
      "<mxlibrary>[]</mxlibrary>",
    ])
      expect(readDrawio(bytesOf(source))).toBeNull();
  });

  it("can't fill the memory", () => {
    const bomb = base64(deflateSync(new Uint8Array(60_000_000).fill(65)));
    expect(readDrawio(bytesOf(file(["Bomb", bomb])))).toEqual({
      pages: [],
      damaged: 1,
    });
    const entities = `<!DOCTYPE mxfile [<!ENTITY a "aaaa">]>${file(["One", model(A)])}`;
    expect(readDrawio(bytesOf(entities))).toBeNull();
  }, 30_000); // It unpacks 50 MB: slow on a busy CI runner.
});

describe("shapes", () => {
  it("keep their place, kind and colors", () => {
    const page = read(
      A +
        shape(
          "c",
          "",
          "rhombus;fillColor=#FFE6CC;strokeColor=#d79b00;",
          [9, 8, 70, 60],
        ) +
        shape(
          "d",
          "",
          "rounded=1;arcSize=50;strokeColor=none;fillColor=#abc;",
          [0, 0, 90, 30],
        ),
    );
    expect(shapes(page)).toMatchObject([
      { kind: "rectangle", color: "white", width: 120, height: 60, size: 12 },
      { kind: "diamond", color: { fill: "#ffe6cc", line: "#d79b00" }, x: 9, y: 8 },
      { kind: "pill", color: { fill: "#aabbcc" }, lineWidth: 0 },
    ]);
    expect(page.differences).toEqual([]);
  });

  it("count their place from what they are in, and stay together with it", () => {
    const page = read(
      shape("g", "", "group", [100, 50, 300, 200]) +
        shape("h", "", "rounded=0;", [10, 10, 200, 100], "g") +
        shape("i", "", "ellipse;", [5, 5, 20, 20], "h") +
        shape("j", "", "ellipse;", [1, 2, 20, 20]),
    );
    const [box, inner, other] = shapes(page);
    expect([box!.x, box!.y, inner!.x, inner!.y]).toEqual([110, 60, 115, 65]);
    expect(box!.groups).toEqual(inner!.groups);
    expect(box!.groups).toHaveLength(2);
    expect(other!.groups).toEqual([]);
  });

  it("are drawn in the order of their layers and boxes", () => {
    const page = read(
      `<mxCell id="top" parent="0"/>` +
        shape("x", "top", "rounded=0;", [0, 0, 50, 50], "top") +
        shape("g", "box", "rounded=0;", [0, 0, 50, 50]) +
        shape("y", "last", "rounded=0;", [0, 0, 50, 50]) +
        shape("z", "inner", "rounded=0;", [0, 0, 50, 50], "g"),
    );
    expect(shapes(page).map(({ text }) => textOf(text))).toEqual([
      "box",
      "inner",
      "last",
      "top",
    ]);
  });

  it("with a title along their side and a color inside are two boxes", () => {
    const page = read(
      shape(
        "s",
        "Session",
        "swimlane;startSize=30;fillColor=#f5f5f5;swimlaneFillColor=#ffeecc;",
        [0, 0, 300, 200],
      ) + shape("a", "", "ellipse;", [10, 40, 50, 50], "s"),
    );
    const [body, title, inner] = shapes(page);
    expect(body).toMatchObject({
      height: 200,
      color: { fill: "#ffeecc" },
      text: [],
    });
    expect(title).toMatchObject({
      height: 30,
      text: [{ text: "Session", bold: true }],
    });
    expect(inner!.groups).toEqual(title!.groups);
  });

  it("have their text at the top when it was there", () => {
    const page = read(
      shape("a", "Title", "rounded=0;verticalAlign=top;", [0, 0, 300, 200]) +
        shape(
          "b",
          "Title",
          "rounded=1;arcSize=5;verticalAlign=top;fillColor=#111111;fontColor=#ffffff;",
          [0, 300, 300, 200],
        ),
    );
    const [frame, box, title] = shapes(page);
    expect(frame).toMatchObject({ kind: "frame", lineStyle: "solid" });
    expect(box).toMatchObject({ kind: "rounded", text: [] });
    expect(title).toMatchObject({
      kind: "text",
      color: { fill: null, line: "#ffffff" },
    });
    expect(title!.y).toBeLessThan(330);
    expect(title!.groups).toEqual(box!.groups);
  });

  it("we don't have say so", () => {
    const page = read(
      shape("a", "", "shape=mxgraph.aws4.user;", [0, 0, 90, 60]) +
        shape(
          "b",
          "Tracker",
          "shape=image;verticalLabelPosition=bottom;verticalAlign=top;image=data:image/png,AAAA;",
          [0, 100, 60, 60],
        ) +
        shape("c", "Up", "rounded=0;rotation=30;", [0, 200, 100, 20]) +
        shape("d", "", "ellipse;shadow=1;", [0, 300, 60, 60]) +
        shape("e", "", "shape=toString;", [0, 400, 60, 60]),
    );
    expect(counts(page)).toEqual({ picture: 1, shape: 2, turned: 1, effect: 1 });
    const [user, picture, label, turned] = shapes(page);
    expect(user!.kind).toBe("rectangle");
    expect(picture).toMatchObject({ color: "gray", lineStyle: "dashed", text: [] });
    expect([...page.pictures.keys()]).toEqual([picture!.id]);
    expect(label).toMatchObject({ kind: "text", y: 162 });
    expect(turned).toMatchObject({ x: 0, y: 200, width: 100, height: 20 });
    expect(page.differences[0]!.items).toEqual([picture!.id]);
  });

  it("turn a quarter, with their text or without", () => {
    const at: At = [0, 0, 100, 40];
    const page = read(
      shape("a", "Up", "rounded=0;rotation=-90;", at) +
        shape("b", "Side", "rounded=0;horizontal=0;", at) +
        shape("c", "", "shape=singleArrow;direction=south;", at) +
        shape("d", "", "triangle;", at) +
        shape("e", "Step", "shape=step;rotation=90;", at) +
        shape("f", "", "shape=step;flipH=1;", at) +
        shape("g", "Or", "triangle;", at),
    );
    expect(page.differences).toEqual([]);
    const found = shapes(page);
    expect(found.map(({ turn }) => turn)).toEqual([
      ...[270, 270, 90, 90, 90, 180, 90],
      // The words of a triangle stand up, though it lies on its side.
      undefined,
    ]);
    expect(found[0]).toMatchObject({ x: 30, y: -30, width: 40, height: 100 });
    expect(found[1]).toMatchObject({ width: 100, height: 40 });
    expect(found[6]!.text).toEqual([]);
    expect(found[7]!.groups).toEqual(found[6]!.groups);
  });

  it("say so when they can't be turned the way they were", () => {
    const at: At = [0, 0, 100, 40];
    const page = read(
      shape("a", "", "shape=note;flipH=1;", at) +
        shape("b", "Down", "rounded=0;rotation=180;", at) +
        shape("c", "", "shape=umlActor;rotation=90;", at),
    );
    expect(counts(page)).toEqual({ turned: 3 });
  });

  it("of UML are ours", () => {
    const page = read(
      shape(
        "a",
        "Ada",
        "shape=umlActor;verticalLabelPosition=bottom;",
        [0, 0, 30, 60],
      ) +
        shape("b", "", "ellipse;shape=startState;fillColor=#000000;", [0, 0, 30, 30]) +
        shape("c", "survey", "shape=folder;", [0, 0, 100, 60]) +
        shape("d", "", "shape=module;", [0, 0, 100, 60]),
    );
    expect(page.differences).toEqual([]);
    expect(shapes(page)).toMatchObject([
      { kind: "actor", height: 84, text: [{ text: "Ada" }] },
      { kind: "start", color: "white" },
      { kind: "package" },
      { kind: "component" },
    ]);
  });

  it("that are hidden are left out", () => {
    const page = read(
      A +
        `<mxCell id="l" parent="0" visible="0"/>` +
        shape("b", "", "ellipse;", [0, 0, 50, 50], "l") +
        shape("c", "", "ellipse;", [0, 0, 50, 50], "l"),
    );
    expect(page.drawing.items).toHaveLength(1);
    expect(page.differences).toEqual([{ what: "hidden", count: 2, items: [] }]);
  });
});

describe("pictures", () => {
  const PNG = "shape=image;image=data:image/png,AAAA;";
  const PIXELS = {
    src: "data:image/png;base64,AAAA",
    width: 200,
    height: 100,
    natural: { width: 200, height: 100 },
  };
  const readAll = (cells: string, asked: Blob[] = []) =>
    withPictures(read(cells), (file) => {
      asked.push(file);
      return Promise.resolve(PIXELS);
    });

  it("in the file come along, each read once", async () => {
    const asked: Blob[] = [];
    const page = await readAll(
      shape("a", "", PNG, [0, 0, 100, 100]) +
        shape(
          "b",
          "Under it",
          `${PNG}imageAspect=0;verticalLabelPosition=bottom;`,
          [200, 0, 100, 100],
        ) +
        arrow("c", 'source="a" target="b"'),
      asked,
    );
    expect(asked.map(({ type, size }) => [type, size])).toEqual([["image/png", 3]]);
    const [first, second, text] = shapes(page);
    // It keeps its shape in the box, unless the file says to fill it.
    expect(first).toMatchObject({ kind: "picture", y: 25, width: 100, height: 50 });
    expect(second).toMatchObject({ kind: "picture", y: 0, width: 100, height: 100 });
    expect(text).toMatchObject({ kind: "text", groups: second!.groups });
    expect(arrows(page)[0]).toMatchObject({ from: { shape: first!.id } });
    expect(page.differences).toEqual([]);
    expect(page.pictures.size).toBe(0);
  });

  it("keep how they are cut and their border", async () => {
    const page = await readAll(
      shape(
        "a",
        "",
        `${PNG}clipPath=inset(10% 25% 40% 25% round 50%);imageBorder=#ff0000;strokeWidth=2;`,
        [0, 0, 100, 50],
      ) + shape("b", "", `${PNG}rounded=1;`, [0, 100, 100, 50]),
    );
    const [cut, whole] = shapes(page);
    expect(cut).toMatchObject({
      color: { fill: null, line: "#ff0000" },
      lineWidth: 2,
      width: 100,
      height: 50,
      picture: { mask: "circle", crop: { x: 50, y: 10, width: 100, height: 50 } },
    });
    expect(whole!.picture).toMatchObject({ mask: "rounded", crop: null });
  });

  it("beside the text of a box are small ones on it", async () => {
    const page = await readAll(
      shape(
        "a",
        "Server",
        "shape=label;image=data:image/svg+xml,%3Csvg/%3E;",
        [0, 0, 120, 60],
      ),
    );
    const [box, icon] = shapes(page);
    expect(textOf(box!.text)).toBe("Server");
    expect(icon).toMatchObject({ kind: "picture", x: 7, y: 18, width: 24, height: 24 });
    expect(icon!.groups).toEqual(box!.groups);
  });

  it("on the web or damaged stay a dashed box, and nothing is fetched", async () => {
    const asked: Blob[] = [];
    const page = await readAll(
      shape("a", "", "shape=image;image=https://example.org/a.png;", [0, 0, 50, 50]) +
        shape("b", "", "shape=image;image=img/lib/a.svg;", [0, 0, 50, 50]) +
        shape("c", "", "shape=image;image=data:image/png,%;", [0, 0, 50, 50]) +
        shape("d", "", PNG, [0, 0, 50, 50]),
      asked,
    );
    expect(asked).toHaveLength(1);
    expect(shapes(page).map(({ kind }) => kind)).toEqual([
      "rectangle",
      "rectangle",
      "rectangle",
      "picture",
    ]);
    expect(counts(page)).toEqual({ picture: 3 });
  });
});

describe("text", () => {
  const says = (value: string, style = "html=1;") =>
    read(shape("a", value, `rounded=0;${style}`, [0, 0, 200, 100]));

  it("keeps its lines, bold and italic", () => {
    const page = says(
      "<b>Signed&nbsp;up</b><br>n = <i>71</i><div>and <span>more</span></div>\n",
    );
    expect(shapes(page)[0]!.text).toEqual([
      { text: "Signed up", bold: true },
      { text: "\nn = " },
      { text: "71", italic: true },
      { text: "\nand more" },
    ]);
    expect(page.differences).toEqual([]);
    expect(shapes(says("<b> & co", "fontStyle=3;"))[0]!.text).toEqual([
      { text: "<b> & co", bold: true, italic: true },
    ]);
  });

  it("keeps its small letters", () => {
    const page = says("<i>R<sup>2</sup></i> of H<sub><b>2</b></sub>O");
    expect(shapes(page)[0]!.text).toEqual([
      { text: "R", italic: true },
      { text: "2", italic: true, small: "up" },
      { text: " of H" },
      { text: "2", bold: true, small: "down" },
      { text: "O" },
    ]);
    expect(page.differences).toEqual([]);
  });

  it("is only read for its words", () => {
    const page = says(
      `<script>window.ran = true</script><img src="x" onerror="window.ran = true">H<sub>2</sub>O`,
    );
    expect(textOf(shapes(page)[0]!.text)).toBe("H2O");
    expect((window as unknown as { ran?: boolean }).ran).toBeUndefined();
    expect(counts(page)).toEqual({ text: 1 });
  });

  it("says when its color is lost", () => {
    expect(counts(says("Red", "html=1;fontColor=#cc0000;"))).toEqual({ text: 1 });
    expect(counts(says("Gray", "html=1;fontColor=#333333;"))).toEqual({});
    expect(counts(says("White", "fillColor=#222222;fontColor=#ffffff;"))).toEqual({});
  });

  it("of a cell with a link or data comes from around it", () => {
    const page = read(
      `<UserObject id="a" label="%who% signs up" who="Ada" placeholders="1" link="https://example.com"><mxCell style="rounded=0;" vertex="1" parent="1"><mxGeometry width="90" height="40" as="geometry"/></mxCell></UserObject>` +
        B +
        arrow("e", `source="a" target="b"`),
    );
    expect(textOf(shapes(page)[0]!.text)).toBe("Ada signs up");
    expect(arrows(page)[0]!.from).toEqual({ shape: shapes(page)[0]!.id });
    expect(counts(page)).toEqual({ link: 1 });
  });
});

describe("arrows", () => {
  it("hold on to their shapes, at the side they had", () => {
    const page = read(
      A +
        B +
        arrow(
          "e",
          `source="a" target="b"`,
          "exitX=1;exitY=0.25;endArrow=open;dashed=1;",
        ) +
        arrow("f", `source="b" target="a"`, "curved=1;startArrow=oval;endArrow=none;"),
    );
    const [a, b] = shapes(page).map(({ id }) => id);
    expect(arrows(page)).toMatchObject([
      {
        from: { shape: a, side: "right", at: 0.25 },
        to: { shape: b },
        route: "straight",
        endHead: "open",
        lineStyle: "dashed",
      },
      { route: "curved", startHead: "dot", endHead: "none" },
    ]);
  });

  it("turn where they were led", () => {
    const point = (x: number, y: number) => `<mxPoint x="${x}" y="${y}"/>`;
    const led = (...points: string[]) =>
      arrows(
        read(
          A +
            shape("b", "", "rounded=0;", [300, 200, 100, 60]) +
            arrow(
              "e",
              `source="a" target="b"`,
              `${ORTHOGONAL}exitX=0.5;exitY=1;entryX=0.5;entryY=0;`,
              `<Array as="points">${points.join("")}</Array>`,
            ),
        ),
      )[0]!.tracks;
    expect(led(point(60, 90), point(350, 90))).toEqual([90]);
    expect(led(point(60, 90), point(200, 90), point(200, 150))).toEqual([90, 200, 150]);
  });

  it("have one label, and texts for the others", () => {
    const label = (id: string, value: string, x: number) =>
      `<mxCell id="${id}" value="${value}" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="e"><mxGeometry x="${x}" relative="1" as="geometry"/></mxCell>`;
    const page = read(
      A +
        B +
        arrow("e", `source="a" target="b"`) +
        label("m", "1", -0.8) +
        label("n", "0..*", 0.8),
    );
    expect(arrows(page)[0]).toMatchObject({ text: [{ text: "1" }], labelAt: 0.1 });
    expect(shapes(page)[2]).toMatchObject({ kind: "text", text: [{ text: "0..*" }] });
    expect(counts(page)).toEqual({ label: 1 });
  });

  it("get the closest arrowhead, and say so", () => {
    const page = read(
      A +
        B +
        arrow("e", `source="a" target="b"`, "endArrow=async;") +
        arrow("f", `source="a" target="b"`, "endArrow=classic;endFill=0;") +
        arrow("g", `source="a" target="b"`, "endArrow=ERmany;"),
    );
    expect(arrows(page).map(({ endHead }) => endHead)).toEqual([
      "filled",
      "filled",
      "oneMany",
    ]);
    expect(counts(page)).toEqual({ arrowhead: 3 });
  });

  it("have the line ends of UML and databases", () => {
    const ends = [
      "startArrow=diamondThin;endArrow=none;",
      "startArrow=diamond;startFill=0;endArrow=open;",
      "endArrow=block;endFill=0;",
      "startArrow=ERmandOne;endArrow=ERzeroToMany;endFill=0;",
      "startArrow=ERzeroToOne;endArrow=ERoneToMany;",
    ];
    const page = read(
      A +
        B +
        ends.map((style, i) => arrow(`e${i}`, `source="a" target="b"`, style)).join(""),
    );
    expect(arrows(page).map(({ startHead, endHead }) => [startHead, endHead])).toEqual([
      ["diamond", "none"],
      ["diamondOpen", "open"],
      ["none", "triangle"],
      ["one", "zeroMany"],
      ["zeroOne", "oneMany"],
    ]);
    expect(page.differences).toEqual([]);
  });

  it("go from line to line at the height they were led through", () => {
    const line = (id: string, x: number) =>
      shape(id, id, "shape=umlLifeline;", [x, 0, 100, 200]);
    const page = read(
      line("a", 0) +
        line("b", 300) +
        arrow(
          "e",
          `source="a" target="b"`,
          "",
          `<Array as="points"><mxPoint x="200" y="100"/></Array>`,
        ),
    );
    const [{ from, to }] = arrows(page) as [Arrow];
    expect(from).toMatchObject({ at: 0.5 });
    expect(to).toMatchObject({ at: 0.5 });
  });

  it("end where a shape without a look is, or on the sheet", () => {
    const page = read(
      A +
        shape("p", "", "group", [300, 0, 40, 60]) +
        arrow("e", `source="a" target="p"`) +
        arrow("f", `source="a"`, "", `<mxPoint x="7" y="8" as="targetPoint"/>`) +
        arrow("g", `source="a"`),
    );
    expect(arrows(page).map(({ to }) => to)).toEqual([
      { x: 320, y: 30 },
      { x: 7, y: 8 },
    ]);
    expect(counts(page)).toEqual({ loose: 1 });
  });
});

describe("rows and columns", () => {
  const CELL = "shape=partialRectangle;fillColor=none;";
  /** A table with its rows and cells, as draw.io writes one. */
  const table = (id: string, style: string, title: number, ...rows: string[][]) =>
    shape(id, title ? "session" : "", `shape=table;startSize=${title};${style}`, [
      0,
      0,
      rows[0]!.length * 90,
      title + rows.length * 30,
    ]) +
    rows
      .map(
        (row, r) =>
          shape(
            `${id}${r}`,
            "",
            "shape=tableRow;fillColor=none;",
            [0, title + r * 30, row.length * 90, 30],
            id,
          ) +
          row
            .map((text, c) =>
              shape(`${id}${r}${c}`, text, CELL, [c * 90, 0, 90, 30], `${id}${r}`),
            )
            .join(""),
      )
      .join("");
  const words = ({ grid }: Shape) => grid!.cells.map((row) => row.map(textOf));

  it("make a table", () => {
    const page = read(table("t", "columnLines=0;", 0, ["", "n"], ["Paper", "32"]));
    const [one, more] = shapes(page);
    expect(more).toBeUndefined();
    expect(one).toMatchObject({ kind: "table", width: 180, height: 60, groups: [] });
    expect(one!.grid).toMatchObject({ lines: "rows", aligns: ["center", "center"] });
    expect(words(one!)).toEqual([
      ["", "n"],
      ["Paper", "32"],
    ]);
    expect(page.differences).toEqual([]);
  });

  it("make a table of a database, with arrows to its rows", () => {
    const rows = [
      ["PK", "id"],
      ["FK", "person_id"],
      ["", "date"],
    ];
    const page = read(
      table("s", "", 30, ...rows) +
        B +
        arrow("e", `source="s1" target="b"`, "exitX=1;exitY=0.5;") +
        arrow("f", `source="b" target="s"`),
    );
    const [one, two] = shapes(page);
    expect(one).toMatchObject({ kind: "entity", text: [{ text: "session" }] });
    expect(words(one!)).toEqual(rows.map((row) => [...row, ""]));
    expect(arrows(page)).toMatchObject([
      { from: { shape: one!.id, row: 1, side: "right" }, to: { shape: two!.id } },
      { to: { shape: one!.id } },
    ]);
  });

  it("stay cell by cell when ours can't hold them", () => {
    const wide = table("t", "", 0, ["a", "b"], ["c", "d"]).replace(
      `id="t00" value="a" style="`,
      `id="t00" value="a" style="colspan=2;`,
    );
    expect(shapes(read(wide)).some(({ kind }) => kind === "table")).toBe(false);
    const colored = table("t", "", 0, ["a", "b"], ["c", "d"]).replace(
      `id="t11" value="d" style="shape=partialRectangle;fillColor=none;`,
      `id="t11" value="d" style="shape=partialRectangle;fillColor=#ffcccc;`,
    );
    expect(shapes(read(colored)).some(({ kind }) => kind === "table")).toBe(false);
  });

  it("make a class of a list with a line in it, and of a text with lines", () => {
    const text = "text;strokeColor=none;fillColor=none;";
    const page = read(
      shape(
        "c",
        "Task",
        "swimlane;childLayout=stackLayout;startSize=26;",
        [0, 0, 160, 112],
      ) +
        shape("d", "+ a", text, [0, 26, 160, 26], "c") +
        shape("e", "+ b", text, [0, 52, 160, 26], "c") +
        shape("f", "", "line;", [0, 78, 160, 8], "c") +
        shape("g", "+ run()", text, [0, 86, 160, 26], "c") +
        shape(
          "h",
          "<p><b>Lab</b></p><hr/><p>+ name</p>",
          "overflow=fill;html=1;",
          [300, 0, 160, 90],
        ) +
        arrow("i", `source="g" target="h"`),
    );
    const [one, two] = shapes(page);
    expect([one, two].map((each) => [each!.kind, textOf(each!.text)])).toEqual([
      ["class", "Task"],
      ["class", "Lab"],
    ]);
    expect(words(one!)).toEqual([["+ a\n+ b"], ["+ run()"]]);
    expect(two!.grid!.rows[1]).toBe(0);
    expect(two!.height).toBe(90);
    expect(arrows(page)[0]!.from).toEqual({ shape: one!.id });
  });

  it("make lanes of a pool, with what is in them on top", () => {
    const lane = (id: string, y: number) =>
      shape(id, id, "swimlane;horizontal=0;startSize=30;", [0, y, 400, 100], "p");
    const page = read(
      shape("p", "Pool", "swimlane;startSize=30;", [10, 10, 400, 230]) +
        lane("One", 30) +
        lane("Two", 130) +
        shape("a", "Step", "rounded=1;", [50, 20, 80, 40], "Two"),
    );
    const [lanes, step] = shapes(page);
    expect(lanes).toMatchObject({
      kind: "lanes",
      x: 10,
      y: 10,
      width: 400,
      height: 230,
    });
    expect(lanes!.grid).toMatchObject({ title: 30, side: true, rows: [100, 100] });
    expect(words(lanes!).map(([name]) => name)).toEqual(["One", "Two"]);
    expect(step).toMatchObject({ x: 60, y: 160, groups: [] });
    expect(page.differences).toEqual([]);
  });

  it("make one lane of a box with a title", () => {
    const page = read(
      shape(
        "s",
        "Session",
        "swimlane;startSize=30;fillColor=#f5f5f5;",
        [0, 0, 300, 200],
      ),
    );
    expect(shapes(page)).toMatchObject([
      { kind: "lanes", width: 300, height: 200, color: { fill: "#f5f5f5" } },
    ]);
  });
});

describe("a page", () => {
  it("in a color gets a box in that color behind it", () => {
    const [sheet] = shapes(read(A, ` background="#101820"`));
    expect(sheet).toMatchObject({ x: -20.5, color: { fill: "#101820" }, lineWidth: 0 });
    expect(shapes(read(A, ` background="#FFFFFF"`))).toHaveLength(1);
  });

  it("that is damaged gives what can be read", () => {
    const page = read(
      A +
        // In itself, in each other, and with the id of the layer.
        shape("q", "", "ellipse;", [0, 0, 50, 50], "q") +
        shape("r", "", "ellipse;", [0, 0, 50, 50], "s") +
        shape("s", "", "ellipse;", [0, 0, 50, 50], "r") +
        shape("1", "", "ellipse;", [0, 0, 50, 50]) +
        shape("t", "", "ellipse;strokeWidth=x;fontSize=NaN;", [0, 0, -5, 50]) +
        `<mxCell id="u" vertex="1" parent="1"/>`,
    );
    expect(shapes(page).map(({ kind }) => kind)).toEqual(["rectangle", "ellipse"]);
  });

  it("with a lot in it, or very deep, still opens", () => {
    const many = Array.from({ length: 3000 }, (_, i) =>
      shape(`n${i}`, "", "ellipse;", [1, 1, 50, 50], i ? `n${i - 1}` : "1"),
    );
    expect(shapes(read(many.join("")))).toHaveLength(3000);
  }, 30_000); // It reads 3,000 shapes: slow on a busy CI runner.
});
