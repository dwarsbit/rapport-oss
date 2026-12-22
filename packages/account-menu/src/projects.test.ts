import { describe, expect, it } from "vitest";
import {
  dateGroup,
  groupProjects,
  searchProjects,
  type ListedProject,
} from "./projects";

const project = (over: Partial<ListedProject>): ListedProject => ({
  id: "p",
  name: "Thesis",
  role: "owner",
  owner: { id: "u", name: "Sam Rivera" },
  source: "online",
  updatedAt: "2026-11-24T14:05:00.000Z",
  ...over,
});

const now = new Date("2026-11-24T16:00:00.000Z");
const at = (iso: string) => dateGroup(new Date(iso), now, true);

describe("dateGroup", () => {
  it("names today, yesterday, earlier this month and older", () => {
    expect(at("2026-11-24T00:00:00.000Z")).toBe("today");
    expect(at("2026-11-23T23:59:59.000Z")).toBe("yesterday");
    expect(at("2026-11-22T12:00:00.000Z")).toBe("month");
    expect(at("2026-11-01T00:00:00.000Z")).toBe("month");
    expect(at("2026-10-31T23:59:59.000Z")).toBe("older");
    expect(at("2025-11-20T12:00:00.000Z")).toBe("older");
  });

  it("keeps yesterday across the start of a month", () => {
    const first = new Date("2026-12-01T09:00:00.000Z");
    expect(dateGroup(new Date("2026-11-30T20:00:00.000Z"), first, true)).toBe(
      "yesterday",
    );
    expect(dateGroup(new Date("2026-11-29T20:00:00.000Z"), first, true)).toBe("older");
  });

  it("counts a change from the future as today", () => {
    expect(at("2026-11-25T08:00:00.000Z")).toBe("today");
  });
});

describe("groupProjects", () => {
  it("sorts most recent first and leaves out empty headings", () => {
    const groups = groupProjects(
      [
        project({ id: "old", updatedAt: "2026-10-14T10:00:00.000Z" }),
        project({ id: "morning", updatedAt: "2026-11-24T11:32:00.000Z" }),
        project({ id: "afternoon", updatedAt: "2026-11-24T14:05:00.000Z" }),
      ],
      now,
      true,
    );
    expect(groups.map((g) => [g.group, g.projects.map((p) => p.id)])).toEqual([
      ["today", ["afternoon", "morning"]],
      ["older", ["old"]],
    ]);
  });
});

describe("searchProjects", () => {
  const projects = [
    project({ id: "a", name: "Thesis" }),
    project({ id: "b", name: "Résumé of the pilot study" }),
  ];
  const ids = (query: string) => searchProjects(projects, query).map((p) => p.id);

  it("searches names without minding case, accents or word order", () => {
    expect(ids("THES")).toEqual(["a"]);
    expect(ids("study resume")).toEqual(["b"]);
    expect(ids("nothing")).toEqual([]);
    expect(ids("   ")).toEqual(["a", "b"]);
  });
});
