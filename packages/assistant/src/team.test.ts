import { describe, expect, it } from "vitest";
import { teamAiBlock } from "./team";

describe("teamAiBlock", () => {
  it("lets every source through without a team or with our models allowed", () => {
    expect(teamAiBlock(undefined, "ours")).toBeNull();
    expect(teamAiBlock("ours", "own-key")).toBeNull();
  });

  it("keeps our models away when the team asks for own keys", () => {
    expect(teamAiBlock("own", "ours")).toContain("doesn't use our AI models");
    expect(teamAiBlock("own", "own-key")).toBeNull();
    expect(teamAiBlock("own", "local")).toBeNull();
  });

  it("allows only a model on the computer, or nothing", () => {
    expect(teamAiBlock("local", "own-key")).toContain("runs on your computer");
    expect(teamAiBlock("local", "local")).toBeNull();
    expect(teamAiBlock("off", "local")).toContain("turned off AI");
  });
});
