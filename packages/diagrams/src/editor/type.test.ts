// @vitest-environment happy-dom
import { expect, it } from "vitest";
import type { Run } from "../model";
import { fromElement, toHtml, trimmed } from "./type";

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
});

it("leaves out what nobody sees at the end", () => {
  expect(trimmed([{ text: "a " }, { text: " \n", bold: true }])).toEqual([
    { text: "a" },
  ]);
  expect(trimmed([{ text: " \n" }])).toEqual([]);
});
