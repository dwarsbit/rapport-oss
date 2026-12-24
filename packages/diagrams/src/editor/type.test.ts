// @vitest-environment happy-dom
import { expect, it } from "vitest";
import type { Run } from "../model";
import {
  fromElement,
  onOneLine,
  retyped,
  toHtml,
  trimmed,
  withTypedFormulas,
} from "./type";

const typed = (html: string) => {
  const field = document.createElement("div");
  field.innerHTML = html;
  return fromElement(field);
};

it("gives back the text it shows", () => {
  const texts: Run[][] = [
    [],
    [{ text: "a <b> & c" }],
    [{ text: "Signed up", bold: true }, { text: "\nn = 71" }],
    [{ text: "one\n\ntwo\n" }],
    [
      { text: "a", bold: true, italic: true },
      { text: " b", italic: true },
    ],
    [
      { text: "R", italic: true },
      { text: "2", small: "up" },
      { text: " = .31, " },
      { text: "β", bold: true },
      { text: "1", bold: true, small: "down" },
    ],
    [
      { text: "d = " },
      { text: "", formula: '\\frac{a}{b} < "c"' },
      { text: "", formula: "x" },
      { text: "\n" },
    ],
  ];
  for (const text of texts) expect(typed(toHtml(text))).toEqual(text);
});

it("reads what browsers make of typing", () => {
  expect(typed("one<div>two</div><div><br></div><div>four</div>")).toEqual([
    { text: "one\ntwo\n\nfour" },
  ]);
  expect(
    typed('a&nbsp;<span style="font-weight: 600">b</span><strong>c</strong>'),
  ).toEqual([{ text: "a " }, { text: "bc", bold: true }]);
  expect(typed('<b>a<span style="font-weight: normal">b</span></b><br>')).toEqual([
    { text: "a", bold: true },
    { text: "b" },
  ]);
  expect(
    typed('x<span style="vertical-align: sub">1</span><sup>2<i>n</i></sup>'),
  ).toEqual([
    { text: "x" },
    { text: "1", small: "down" },
    { text: "2", small: "up" },
    { text: "n", italic: true, small: "up" },
  ]);
});

it("leaves out what nobody sees at the end", () => {
  expect(trimmed([{ text: "a " }, { text: " \n", bold: true }])).toEqual([
    { text: "a" },
  ]);
  expect(trimmed([{ text: " \n" }])).toEqual([]);
});

it("keeps the styles of a label that is typed on one line", () => {
  const label: Run[] = [
    { text: "b", italic: true },
    { text: "1", small: "down" },
    { text: "\n= .42" },
  ];
  expect(onOneLine(label)).toBe("b1 = .42");
  expect(retyped(label, "b1 = .427")).toEqual([
    label[0],
    label[1],
    { text: "\n= .427" },
  ]);
  expect(retyped(label, "b12 = .42")[1]).toEqual({ text: "12", small: "down" });
  expect(retyped(label, "ab1 = .42")[0]).toEqual({ text: "ab", italic: true });
  expect(retyped(label, "b")).toEqual([label[0]]);
  expect(retyped(label, "")).toEqual([]);
  expect(retyped([], "a 😀")).toEqual([{ text: "a 😀" }]);
  expect(retyped([{ text: "😀" }], "😁")).toEqual([{ text: "😁" }]);
});

it("makes formulas of LaTeX between dollar signs", () => {
  const typed = (text: string) => withTypedFormulas([{ text }], (tex) => tex !== "no");
  expect(typed("so $R^2$ = .3")).toEqual([
    { text: "so " },
    { text: "", formula: "R^2" },
    { text: " = .3" },
  ]);
  expect(typed("$a$, $\\$b$")).toEqual([
    { text: "", formula: "a" },
    { text: ", " },
    { text: "", formula: "\\$b" },
  ]);
  for (const text of [
    "from $5 to $6",
    "$5,$6",
    "$no$",
    "$ a$",
    "\\$a$",
    "$a\nb$",
    "$$",
    "😀$",
  ])
    expect(typed(text)).toEqual([{ text }]);
  expect(
    withTypedFormulas([{ text: "😀$x" }, { text: "^2$", bold: true }], () => true),
  ).toEqual([{ text: "😀" }, { text: "", formula: "x^2" }]);
});

it("keeps formulas in a label that is typed on one line", () => {
  const label: Run[] = [
    { text: "b", italic: true },
    { text: "", formula: "x^2" },
    { text: "!" },
  ];
  expect(onOneLine(label)).toBe("b$x^2$!");
  expect(retyped(label, "b$x^2$?")).toEqual([label[0], label[1], { text: "?" }]);
  expect(retyped(label, "ab$x^2$!")[1]).toEqual(label[1]);
  expect(retyped(label, "b$x^3$!")).toEqual([label[0], { text: "$x^3$!" }]);
  expect(retyped(label, "b$x^2$ $y$!")[1]).toEqual(label[1]);
});
