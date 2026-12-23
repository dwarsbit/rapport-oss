import { describe, expect, it } from "vitest";
import {
  quizBlanks,
  quizProblems,
  teacherQuizContent,
  type TeacherQuizContent,
} from "../src/index.js";

const content = (items: object[]): TeacherQuizContent =>
  teacherQuizContent.parse({ items });

describe("a blanks text", () => {
  it("comes apart around its gaps", () => {
    expect(quizBlanks("A {{p-value|p value}} below {{0.05}}.")).toEqual({
      parts: ["A ", " below ", "."],
      gaps: [["p-value", "p value"], ["0.05"]],
    });
    expect(quizBlanks("An empty {{ | }} gap")).toEqual({
      parts: ["An empty {{ | }} gap"],
      gaps: [],
    });
  });
});

describe("a quiz's draft", () => {
  it("may be unfinished, and says what is missing", () => {
    expect(quizProblems(content([]))).toEqual([{ id: null, problem: "no_questions" }]);
    const found = quizProblems(
      content([
        { id: "a", kind: "choice" },
        { id: "b", kind: "choice", prompt: "Which?", choices: [{ text: "One" }] },
        {
          id: "c",
          kind: "choice",
          prompt: "Which?",
          choices: [{ text: "One" }, { text: "Two" }],
        },
        { id: "d", kind: "number", prompt: "How many?" },
        { id: "e", kind: "blanks", text: "No gap here." },
        { id: "f", kind: "order", prompt: "In order", items: ["Same", "Same "] },
        {
          id: "g",
          kind: "exercise",
          text: "",
          parts: [{ id: "g1", kind: "short", prompt: "Why?" }],
        },
        { id: "h", kind: "blanks", text: "One {{gap}}." },
      ]),
    );
    expect(found).toEqual([
      { id: "a", problem: "no_prompt" },
      { id: "b", problem: "too_few" },
      { id: "c", problem: "no_right_choice" },
      { id: "d", problem: "no_answer" },
      { id: "e", problem: "no_blanks" },
      { id: "f", problem: "same_twice" },
      { id: "g", problem: "no_prompt" },
      { id: "g1", problem: "no_answer" },
    ]);
  });

  it("refuses two questions with one id, and text that can't be kept", () => {
    const refused = (items: object[]) =>
      expect(teacherQuizContent.safeParse({ items }).success).toBe(false);
    refused([
      { id: "a", kind: "short" },
      { id: "b", kind: "exercise", parts: [{ id: "a", kind: "short" }] },
    ]);
    refused([{ id: "a", kind: "short", prompt: "A null \0 character" }]);
    refused([{ id: "a", kind: "short", prompt: "Half an emoji \ud83d" }]);
    expect(
      content([{ id: "a", kind: "short", prompt: "A whole one 🎓" }]).items,
    ).toHaveLength(1);
  });
});
