import process from "node:process";
import { ON_PHONES } from "@scholarkit/features/phones";
import type { FeatureId } from "./registry";

/**
 * Whether a build has a feature in it, as the value of a constant in an app's vite.config.ts:
 *
 *     define: { __CHART__: inBuild("chart", command) }
 *
 * Browser and desktop builds have every feature, and `isShown` says whether to show it. A phone
 * build has only the features in `ON_PHONES`, so the rest isn't there at all. Tauri says which
 * platform it builds for: `ios`, `android`, or `androideabi` for older Android phones.
 */
export function inBuild(id: FeatureId, command: "serve" | "build"): string {
  const phone = /^(ios|android)/.test(process.env.TAURI_ENV_PLATFORM ?? "");
  return JSON.stringify(!phone || command === "serve" || ON_PHONES.includes(id));
}
