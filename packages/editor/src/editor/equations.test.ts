import { describe, expect, it } from "vitest";
import { writeTex } from "./equations";

describe("writeTex", () => {
  it("writes over what is selected and puts the caret after it", () => {
    expect(writeTex("x <= y", [2, 4], "\\leq", 4)).toEqual({
      latex: "x \\leq y",
      caret: 6,
    });
  });

  it("keeps a command apart from a letter after it", () => {
    expect(writeTex("xy", [1, 1], "\\in", 3)).toEqual({ latex: "x\\in y", caret: 5 });
    expect(writeTex("x2", [1, 1], "\\in", 3).latex).toBe("x\\in2");
    expect(writeTex("xy", [1, 1], "\\mathbb{R}", 10).latex).toBe("x\\mathbb{R}y");
  });

  it("puts the caret where there is something to write", () => {
    expect(writeTex("xy", [1, 1], "\\hat{}", 5).caret).toBe(6);
  });
});
