import { describe, expect, it } from "vitest";
import { draftMap, type DraftClaim } from "./draft.js";
import { writeArgdown } from "./map.js";

const claim = (id: string, parent: string | null, extra: Partial<DraftClaim> = {}) =>
  ({
    id,
    parent,
    relation: "reason",
    text: `Claim ${id}.`,
    unstated: false,
    source: null,
    ...extra,
  }) satisfies DraftClaim;

describe("drafts of argument maps", () => {
  it("hangs each claim under the one it speaks to", () => {
    const map = draftMap("Mill", [
      claim("c", null, { source: "[Mill 1859, ch. 2](On%20Liberty.epub#chapter=2)" }),
      claim("r1", "c"),
      claim("o1", "r1", { relation: "objection" }),
      claim("u", "c", { unstated: true }),
    ])!;
    expect(writeArgdown(map)).toBe(
      [
        "# Mill",
        "",
        "[Claim c]: Claim c. [Mill 1859, ch. 2](On%20Liberty.epub#chapter=2)",
        "  <+ [Claim r1]: Claim r1.",
        "    <- [Claim o1]: Claim o1.",
        "  <+ [Claim u]: Claim u. #unstated",
      ].join("\n"),
    );
  });

  it("puts claims with a missing parent or a loop under the conclusion", () => {
    const map = draftMap("", [
      claim("c", null),
      claim("a", "b"),
      claim("b", "a"),
      claim("x", "nowhere"),
    ])!;
    expect(map.root!.children.map((child) => child.text)).toEqual([
      "Claim a.",
      "Claim b.",
      "Claim x.",
    ]);
  });

  it("gives no map without claims", () => {
    expect(draftMap("", [])).toBeNull();
  });
});
