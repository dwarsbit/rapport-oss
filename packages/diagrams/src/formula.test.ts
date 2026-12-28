// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from "vitest";
import { keyed } from "./editor/FormulaField";
import { formulaOf, loadFormulas } from "./formula";
import { boxOf } from "./geometry";
import { newShape, type Drawing, type Run } from "./model";
import { toPdf } from "./pdf";
import { inDark, toSvg } from "./picture";
import { fitted } from "./shapes";
import { layOut } from "./text";

const drawing = (...text: Run[]): Drawing => ({
  items: [newShape("rectangle", { x: 0, y: 0, width: 140, height: 40 }, { text })],
});

it("shows the LaTeX until it can set formulas", () => {
  expect(formulaOf("x^2")).toBeNull();
  const [line] = layOut([{ text: "", formula: "x^2" }], "sans", 14);
  expect(line!.pieces).toMatchObject([{ text: "x^2", face: "mono" }]);
});

describe("a formula", () => {
  beforeAll(loadFormulas);

  it("is an outline", () => {
    const { path, width, up, down } = formulaOf("x_1")!;
    const box = boxOf(
      path.flatMap((step) =>
        step[0] === "Z" ? [] : [{ x: step.at(-2) as number, y: step.at(-1) as number }],
      ),
    )!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(-box.y).toBeCloseTo(up, 1);
    expect(box.y + box.height).toBeCloseTo(down, 1);
  });

  it("isn't set when it is wrong, or could do harm", () => {
    const wrong = [
      "\\frac{a}{b",
      "\\nonsense",
      "\\href{javascript:alert(1)}{x}",
      "\\def\\x{\\x}\\x",
      "\\DeclareMathOperator{\\foo}{foo}",
      "\\rule{900em}{1em}",
      "%",
    ];
    for (const tex of wrong) expect(formulaOf(tex), tex).toBeNull();
    // The same one twice isn't a mistake.
    for (const tex of ["\\label{a}x", "\\label{a}x "])
      expect(formulaOf(tex)).not.toBeNull();
  });

  it("draws the lines of tables and boxes", () => {
    const table = "\\begin{array}{c|c}a&b\\\\\\hline c&d\\end{array}";
    const steps = (tex: string) => formulaOf(tex)!.path.length;
    expect(steps(table) - steps(table.replace("\\hline", ""))).toBe(5);
    expect(steps("\\boxed{x}") - steps("x")).toBe(10);
    expect(formulaOf("\\overbrace{a+b+c}^{n}")).not.toBeNull();
    expect(formulaOf("\\ce{H2O}")).not.toBeNull();
  });

  it("has the letters of every language in Latin script", () => {
    // Without × and ÷, and without two letters that nobody writes anymore.
    const letters = Array.from({ length: 0x17f - 0xbf }, (_, i) =>
      String.fromCodePoint(0xc0 + i),
    ).filter((char) => !"×÷ĸŉ".includes(char));
    for (const char of [...letters, ..."ȘșȚțẞ¡¿«»‹›‚„“”§€"])
      for (const command of ["text", "textit", "textbf", "textsf", "texttt"])
        expect(formulaOf(`\\${command}{${char}}`), `${command} ${char}`).not.toBeNull();
    for (const tex of [
      "größe",
      "\\mathit{größe}",
      "\\boldsymbol{ö}",
      "v_{\\text{größe}}",
    ])
      expect(formulaOf(tex), tex).not.toBeNull();
    // Not these yet.
    expect(formulaOf("\\text{Ж}")).toBeNull();
  }, 30_000); // It sets every letter in five styles: slow on a busy CI runner.

  it("puts an accent above its letter, in the middle", () => {
    const partsOf = (char: string) => {
      const { path, width, up } = formulaOf(`\\text{${char}}`)!;
      const places = path.flatMap((step) =>
        step[0] === "Z" ? [] : [{ x: step.at(-2) as number, y: step.at(-1) as number }],
      );
      return { places, width, up };
    };
    for (const [plain, accented] of ["oö", "OÖ", "eé", "hĥ", "ıi", "ıî"]) {
      const [letter, whole] = [partsOf(plain!), partsOf(accented!)];
      expect(whole.width).toBeCloseTo(letter.width);
      expect(whole.up).toBeGreaterThan(letter.up);
    }
    for (const [plain, accented] of ["oö", "OÖ", "ıî"]) {
      const letter = partsOf(plain!).places;
      const accent = boxOf(partsOf(accented!).places.slice(letter.length))!;
      const own = boxOf(letter)!;
      expect(accent.y + accent.height).toBeLessThan(own.y);
      expect(accent.x + accent.width / 2).toBeCloseTo(own.x + own.width / 2, 1);
    }
  });

  it("reads a letter and its accent as one, also when they are two characters", () => {
    expect(formulaOf("\\text{o\u0308}")).toEqual(formulaOf("\\text{ö}"));
  });

  it("sets a name with accents without gaps", () => {
    expect(formulaOf("\\operatorname{größe}")!.width).toBeCloseTo(
      formulaOf("\\text{größe}")!.width,
    );
  });

  it("makes its line, and its shape, as high as it is", () => {
    const [low, high] = layOut(
      [{ text: "one\n" }, { text: "", formula: "\\dfrac{a}{\\dfrac{b}{c}}" }],
      "sans",
      14,
    );
    expect(low!.height).toBe(20);
    expect(high!.height).toBeGreaterThan(40);
    const [shape] = drawing({ text: "", formula: "\\dfrac{a}{\\dfrac{b}{c}}" }).items;
    expect(fitted(shape as never).height).toBeGreaterThan(40);
  });

  it("is in every picture without a font", async () => {
    const one = drawing({ text: "", formula: "R^2" });
    const svg = await toSvg(one);
    expect(svg).toContain('{"version":2,');
    expect(svg).toContain('{"formula":"R^2"}');
    expect(svg).not.toContain("<text");
    expect(svg.match(/<path/g)).toHaveLength(2);
    expect((await inDark(svg))!.match(/<path/g)).toHaveLength(2);
    const pdf = Array.from(await toPdf(one), (byte) => String.fromCharCode(byte));
    expect(pdf.join("")).not.toContain("/FontFile2");
  });
});

it("writes with its keys around what is selected", () => {
  const press = (writes: string, selected = "") => {
    const { text, from, to } = keyed(writes, selected);
    return [text, text.slice(from, to)];
  };
  expect(press("\\frac{▢[a]}{b}")).toEqual(["\\frac{a}{b}", "a"]);
  expect(press("\\frac{▢[a]}{b}", "x+1")).toEqual(["\\frac{x+1}{b}", "b"]);
  expect(press("\\bar{▢[x]}", "y")).toEqual(["\\bar{y}", ""]);
  expect(press("^{[2]}")).toEqual(["^{2}", "2"]);
  expect(press("^{[2]}", "R")).toEqual(["R^{2}", "2"]);
  expect(press("\\beta ", "x")).toEqual(["x\\beta ", ""]);
});
