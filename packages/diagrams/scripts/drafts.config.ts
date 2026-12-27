import { defineConfig } from "vitest/config";

/** Only for `pnpm --filter @scholarkit/diagrams drafts`: it asks a real model, and that costs money. */
export default defineConfig({
  test: { include: ["scripts/drafts.ts"], testTimeout: 300_000, maxConcurrency: 3 },
});
