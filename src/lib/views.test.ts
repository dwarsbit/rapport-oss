import { describe, expect, it } from "vitest";
import { interviewPage, pathOf, viewOf } from "./views";

describe("addresses", () => {
  it("reads and writes every view", () => {
    for (const path of ["/", "/to-check", "/binders/a%2Fb", "/recordings/r1"])
      expect(pathOf(viewOf(path))).toBe(path);
    expect(viewOf("/binders/a%2Fb")).toEqual({ kind: "binder", id: "a/b" });
    expect(viewOf("/anything/else")).toEqual({ kind: "all" });
    expect(viewOf("/recordings/")).toEqual({ kind: "all" });
  });
});

describe("the interview in Binder", () => {
  const from = "https://rapport.scholarkit.app/recordings/r1";

  it("names the recording and where the interview was written", () => {
    expect(interviewPage("b1", { id: "r1", item: "items/P08 & P09.md" }, from)).toBe(
      "https://binder.scholarkit.app/projects/b1?recording=r1&item=items%2FP08+%26+P09.md",
    );
  });

  it("goes by the recording alone without a path", () => {
    expect(interviewPage("b1", { id: "r1", item: null }, from)).toBe(
      "https://binder.scholarkit.app/projects/b1?recording=r1",
    );
  });
});
