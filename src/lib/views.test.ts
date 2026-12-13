import { describe, expect, it } from "vitest";
import { pathOf, viewOf } from "./views";

describe("addresses", () => {
  it("reads and writes every view", () => {
    for (const path of ["/", "/to-check", "/binders/a%2Fb", "/recordings/r1"])
      expect(pathOf(viewOf(path))).toBe(path);
    expect(viewOf("/binders/a%2Fb")).toEqual({ kind: "binder", id: "a/b" });
    expect(viewOf("/anything/else")).toEqual({ kind: "all" });
    expect(viewOf("/recordings/")).toEqual({ kind: "all" });
  });
});
