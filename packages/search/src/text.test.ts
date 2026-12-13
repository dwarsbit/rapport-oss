import { describe, expect, it } from "vitest";
import { searchText } from "./text.js";

describe("searchText", () => {
  it("keeps the words a page shows, a line per block", () => {
    const markdown = [
      "## Open tasks",
      "- [x] Translate the **consent form**, *now* and _soon_.",
      "Keep snake_case and 2 * 3 as they are.",
      "| Week | Step |",
      "| --- | --- |",
      "| 46 | Print |",
      "```slide",
      "layout: title",
      "```",
      "```python",
      "print('hi')",
      "```",
    ].join("\n");
    expect(searchText(markdown)).toBe(
      [
        "Open tasks",
        "Translate the consent form, now and soon.",
        "Keep snake_case and 2 * 3 as they are.",
        "Week · Step",
        "46 · Print",
        "print('hi')",
      ].join("\n"),
    );
  });
});
