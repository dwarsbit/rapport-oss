import { describe, expect, it } from "vitest";
import { DASHBOARD_WIDGETS, dashboardLayoutOf } from "../src/index.js";

describe("the dashboard's layout", () => {
  it("shows every widget in its own order until someone changes it", () => {
    for (const stored of [null, undefined, {}, "x", { order: 1, hidden: null }])
      expect(dashboardLayoutOf(stored)).toEqual({
        order: [...DASHBOARD_WIDGETS],
        hidden: [],
      });
  });

  it("keeps the chosen order, and puts widgets added since last", () => {
    expect(
      dashboardLayoutOf({ order: ["comments", "deadlines"], hidden: ["practice"] }),
    ).toEqual({
      order: [
        "comments",
        "deadlines",
        "courses",
        "practice",
        "grading",
        "transcripts",
        "highlight",
      ],
      hidden: ["practice"],
    });
  });

  it("leaves out unknown widgets and doubles", () => {
    const layout = dashboardLayoutOf({
      order: ["gone", "practice", "practice", "deadlines"],
      hidden: ["gone", "comments", "comments"],
    });
    expect(layout.order).toHaveLength(DASHBOARD_WIDGETS.length);
    expect(layout.order.slice(0, 2)).toEqual(["practice", "deadlines"]);
    expect(layout.hidden).toEqual(["comments"]);
  });
});
