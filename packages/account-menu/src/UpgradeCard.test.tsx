import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UpgradeCard } from "./UpgradeCard";

const card = {
  illustration: "badges" as const,
  title: "Create a team with Pro",
  lines: ["Invite people on any plan"],
};

describe("the upgrade card", () => {
  it("says what you get, what it costs and where to get it", () => {
    const html = renderToStaticMarkup(
      <UpgradeCard {...card} plan="pro" href="/account?plan=pro#plan" />,
    );
    expect(html).toContain("Create a team with Pro");
    expect(html).toContain("Invite people on any plan");
    expect(html).toMatch(/€\d+ a month, or €\d+ a year/);
    expect(html).toContain('href="/account?plan=pro#plan"');
    expect(html).toContain("Get Pro");
    expect(html).toContain("Compare all plans");
  });

  it("names the student price of Plus", () => {
    const html = renderToStaticMarkup(<UpgradeCard {...card} plan="plus" href="/x" />);
    expect(html).toMatch(/€\d+ a month, or €\d+ for students/);
  });

  it("sells nothing without a way to get the plan, as in the phone apps", () => {
    const html = renderToStaticMarkup(<UpgradeCard {...card} plan="pro" />);
    expect(html).toContain("Create a team with Pro");
    expect(html).not.toContain("€");
    expect(html).not.toContain("<a");
    expect(html).not.toContain("<button");
  });
});
