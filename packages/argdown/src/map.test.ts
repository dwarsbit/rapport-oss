import { describe, expect, it } from "vitest";
import {
  addClaim,
  claimAt,
  formSections,
  layoutMap,
  moveClaim,
  newMap,
  numberClaims,
  readArgdown,
  removeClaim,
  roleAt,
  standardFormMarkdown,
  updateClaim,
  writeArgdown,
} from "./index.js";

const MILL = `# Why silencing is wrong

[Never silence]: We should never silence the expression of an opinion. [ch. 2](On%20Liberty.epub#chapter=2&text=peculiar%20evil)
  <+ [May be true]: The silenced opinion may be true. [@mill1859, ch. 2]
    <+ [Not infallible]: Those who silence it are not infallible.
    <+ [Absolute certainty]: Silencing it treats their certainty as absolute certainty.
      <- [Public authority]: Forbidding error assumes no more infallibility than any other act of public authority.
        <- [Survived challenge]: Acting on an opinion that has survived every challenge is not the same as forbidding the challenge.
  <+ [Possible truth]: Robbing everyone of a possible truth is a wrong. #unstated
  <+ [Collision with error]: If the opinion is false, we lose the livelier impression of truth.`;

describe("readArgdown and writeArgdown", () => {
  it("reads claims, relations, sources and unstated premises", () => {
    const map = readArgdown(MILL);
    expect(map.title).toBe("Why silencing is wrong");
    expect(map.root?.text).toBe(
      "We should never silence the expression of an opinion.",
    );
    expect(map.root?.source).toBe(
      "[ch. 2](On%20Liberty.epub#chapter=2&text=peculiar%20evil)",
    );
    expect(claimAt(map, [0])?.source).toBe("[@mill1859, ch. 2]");
    expect(claimAt(map, [1])?.unstated).toBe(true);
    expect(claimAt(map, [1])?.text).toBe(
      "Robbing everyone of a possible truth is a wrong.",
    );
    expect(roleAt(map, [0, 1, 0])).toBe("objection");
    expect(roleAt(map, [0, 1, 0, 0])).toBe("reply");
    expect(map.rest).toEqual([]);
  });

  it("writes back what it read", () => {
    expect(writeArgdown(readArgdown(MILL))).toBe(MILL);
  });

  it("keeps lines it doesn't read, with the lines under them", () => {
    const text = `[A]: A claim.
  <+ [B]: A reason.
  +> <Other>: something else
    <+ [C]: Under the line it doesn't read.
  <- [D]: An objection.

<Argument>

(1) premise
-----
(2) conclusion`;
    const map = readArgdown(text);
    expect(map.root?.children.map((c) => c.text)).toEqual([
      "A reason.",
      "An objection.",
    ]);
    expect(map.rest).toContain("  +> <Other>: something else");
    expect(map.rest).toContain("    <+ [C]: Under the line it doesn't read.");
    expect(map.rest).toContain("(2) conclusion");
    const again = readArgdown(writeArgdown(map));
    expect(again.rest).toEqual(map.rest);
  });

  it("names new claims from their words, each name once", () => {
    let map = newMap("We should never silence an opinion.");
    map = addClaim(map, [], "reason", { text: "Silencing is wrong" }).map;
    map = addClaim(map, [], "reason", { text: "Silencing is wrong, again" }).map;
    map = addClaim(map, [], "objection").map;
    expect(writeArgdown(map)).toBe(
      [
        "[We should never silence]: We should never silence an opinion.",
        "  <+ [Silencing is wrong]: Silencing is wrong",
        "  <+ [Silencing is wrong, again]: Silencing is wrong, again",
        "  <- [Claim]:",
      ].join("\n"),
    );
  });

  it("names a claim again once its words are written", () => {
    const map = readArgdown("[Claim]:\n  <+ [Claim 2]:");
    const named = updateClaim(map, [0], {
      text: "Those who silence it are not infallible.",
    });
    expect(writeArgdown(named)).toBe(
      "[Claim]:\n  <+ [Those who silence it]: Those who silence it are not infallible.",
    );
  });

  it("writes each claim on one line", () => {
    const map = updateClaim(newMap(), [], { text: "One\nclaim   here" });
    expect(writeArgdown(map)).toBe("[One claim here]: One claim here");
  });
});

describe("changes", () => {
  const map = readArgdown(MILL);

  it("adds and removes claims", () => {
    const added = addClaim(map, [2], "objection", { text: "Not always." });
    expect(added.path).toEqual([2, 0]);
    expect(claimAt(added.map, [2, 0])?.relation).toBe("objection");
    expect(claimAt(map, [2])?.children).toHaveLength(0);
    const removed = removeClaim(added.map, [0]);
    expect(removed.root?.children).toHaveLength(2);
    expect(removeClaim(map, [])).toBe(map);
  });

  it("moves a claim with what is under it, never under itself", () => {
    const moved = moveClaim(map, [0, 1], [2]);
    expect(moved?.path).toEqual([2, 0]);
    expect(claimAt(moved!.map, [2, 0, 0])?.text).toMatch(/^Forbidding error/);
    expect(moveClaim(map, [0], [0, 1])).toBeNull();
    expect(moveClaim(map, [], [1])).toBeNull();
  });
});

describe("numbers and standard form", () => {
  const map = readArgdown(MILL);

  it("numbers premises before what they support", () => {
    const labels = numberClaims(map);
    expect(Object.fromEntries(labels)).toEqual({
      "0.0": "1",
      "0.1": "2",
      "0": "3",
      "1": "4",
      "2": "5",
      "": "6",
      "0.1.0": "O1",
      "0.1.0.0": "R1",
    });
  });

  it("lists the arguments, the main one after the ones for its premises", () => {
    const sections = formSections(map);
    expect(sections.map((s) => s.heading)).toEqual([
      "Argument for (3)",
      "Main argument",
      "Objections and replies",
    ]);
    expect(sections[1].premises.map((l) => l.label)).toEqual(["(3)", "(4)", "(5)"]);
    expect(sections[1].premises[1].unstated).toBe(true);
    expect(sections[2].premises.map((l) => `${l.label} ${l.against}`)).toEqual([
      "O1 (2)",
      "R1 O1",
    ]);
  });

  it("writes standard form as paragraphs", () => {
    const markdown = standardFormMarkdown(map);
    expect(markdown).toContain(
      "*Argument for (3)*\n\n(1) Those who silence it are not infallible.",
    );
    expect(markdown).toContain(
      "―――\n\n(6) We should never silence the expression of an opinion.",
    );
    expect(markdown).toContain(
      "(4) Robbing everyone of a possible truth is a wrong. (unstated)",
    );
    expect(markdown).toContain("O1 Against (2): Forbidding error");
  });

  it("shows a lone conclusion as the main argument", () => {
    expect(formSections(newMap("Just this."))).toEqual([
      {
        heading: "Main argument",
        premises: [],
        conclusion: { label: "(1)", text: "Just this.", source: null, unstated: false },
      },
    ]);
  });
});

describe("layoutMap", () => {
  it("centres each claim over the claims under it", () => {
    const map = readArgdown("[A]: a\n  <+ [B]: b\n  <+ [C]: c\n    <- [D]: d");
    const layout = layoutMap(map, () => ({ width: 100, height: 40 }), { x: 20, y: 50 });
    const at = (key: string) => layout.boxes.find((b) => b.path.join(".") === key)!;
    expect(layout.width).toBe(220);
    expect(layout.height).toBe(40 * 3 + 50 * 2);
    expect(at("").x).toBe(60);
    expect(at("0").x).toBe(0);
    expect(at("1").x).toBe(120);
    expect(at("1.0").y).toBe(180);
    expect(layout.edges).toHaveLength(3);
  });
});
