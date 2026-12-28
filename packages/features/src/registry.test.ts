import { afterEach, describe, expect, it, vi } from "vitest";
import { features, featureOf, shownState, type FeatureState } from "./registry";
import { inBuild } from "./vite";

describe("features", () => {
  it("need only features there are", () => {
    for (const { needs } of features) if (needs) expect(featureOf(needs)).toBeDefined();
  });

  it("are never shown further than the feature they need", () => {
    const state = (chart: FeatureState, tests: FeatureState) =>
      shownState("chart-tests", (id) => (id === "chart" ? chart : tests));
    expect(state("hidden", "everyone")).toBe("hidden");
    expect(state("testers", "everyone")).toBe("testers");
    expect(state("everyone", "testers")).toBe("testers");
    expect(state("everyone", "everyone")).toBe("everyone");
  });
});

describe("inBuild", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("leaves out of phone builds what phones don't have", () => {
    expect(inBuild("chart", "build")).toBe("true");
    vi.stubEnv("TAURI_ENV_PLATFORM", "darwin");
    expect(inBuild("chart", "build")).toBe("true");
    for (const platform of ["ios", "android", "androideabi"]) {
      vi.stubEnv("TAURI_ENV_PLATFORM", platform);
      expect(inBuild("chart", "build")).toBe("false");
      expect(inBuild("chart", "serve")).toBe("true");
    }
  });
});
