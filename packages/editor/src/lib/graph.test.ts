import { describe, expect, it } from "vitest";
import {
  colorFields,
  colorValue,
  neighbourhood,
  pointOut,
  projectGraph,
  showGraph,
  tiesOf,
  workLabel,
} from "./graph";
import { layoutGraph, placeLabels } from "./graph-layout";
import { emptyReference } from "../references/reference";

const lee = `- key: lee2004
  type: article
  author: ["Lee, John D.", "See, Katrina A."]
  title: "Trust in automation: designing for appropriate reliance"
  year: "2004"
  doi: 10.1518/hfes.46.1.50_30392`;

const hoff = `- key: hoff2015
  type: article
  author: ["Hoff, Kevin Anthony", "Bashir, Masooda"]
  title: Trust in automation
  year: "2015"`;

const fence = (yaml: string) => "```bibliography\n" + yaml + "\n```";

const pages: Record<string, string> = {
  "Chapters/2 Trust in automation.md": `---
title: 2 Trust in automation
---
Trust is [[Calibration|calibrated]] when it fits [@lee2004]. Layers [@hoff2015].

${fence(`${lee}\n${hoff}`)}
`,
  // The same work under another key: the DOI makes it one dot.
  "Concepts/Calibration.md": `---
title: Calibration
---
See [@lee-see]. Back to [the chapter](../Chapters/2%20Trust%20in%20automation.md).

${fence(lee.replace("key: lee2004", "key: lee-see"))}
`,
  "Reading list.md": `---
title: Reading list
database:
  properties:
    - key: cite
      kind: citation
    - key: chapter
      kind: page
    - key: status
      kind: status
  views:
    - name: Table
---
`,
  "Reading list/Lee and See 2004.md": `---
title: Lee and See 2004
cite: lee2004
chapter: "[[2 Trust in automation]]"
status: Read
---
Notes.
`,
  "Reading list/Merritt 2008.md": `---
title: Merritt 2008
chapter: 4 Findings
status: To read
---
`,
  "Lonely.md": "No links here.\n",
};

const ids = (lines: { from: string; to: string }[]) =>
  lines.map((line) => `${line.from} -> ${line.to}`).sort();

describe("projectGraph", () => {
  const graph = projectGraph(pages);

  it("joins an entry with the work it stands for", () => {
    const entry = graph.dots.find(
      (dot) => dot.id === "Reading list/Lee and See 2004.md",
    );
    expect(entry?.reference?.key).toBe("lee2004");
    expect(entry?.database).toBe("Reading list.md");
    expect(entry?.values?.status).toBe("Read");
    expect(
      graph.dots.some((dot) => dot.kind === "work" && dot.label.startsWith("Lee")),
    ).toBe(false);
  });

  it("draws links, page fields and citations, once per pair", () => {
    expect(ids(graph.lines)).toEqual(
      [
        "Chapters/2 Trust in automation.md -> Concepts/Calibration.md",
        "Chapters/2 Trust in automation.md -> Reading list/Lee and See 2004.md",
        "Chapters/2 Trust in automation.md -> work:key:hoff2015",
        "Concepts/Calibration.md -> Reading list/Lee and See 2004.md",
      ].sort(),
    );
    expect(graph.lines.find((line) => line.to === "work:key:hoff2015")?.kind).toBe(
      "cites",
    );
  });

  it("keeps a page with no links, and a work cited without a note", () => {
    expect(graph.dots.find((dot) => dot.id === "Lonely.md")?.label).toBe("Lonely");
    expect(graph.dots.find((dot) => dot.id === "work:key:hoff2015")?.label).toBe(
      "Hoff and Bashir 2015",
    );
  });

  it("leaves out works without a page when asked", () => {
    const only = projectGraph(pages, { pagesOnly: true });
    expect(only.dots.every((dot) => dot.kind === "page")).toBe(true);
    expect(ids(only.lines)).toContain(
      "Concepts/Calibration.md -> Reading list/Lee and See 2004.md",
    );
  });

  it("draws a line for a page field written without brackets", () => {
    const withChapter = projectGraph({
      ...pages,
      "Chapters/4 Findings.md": "---\ntitle: 4 Findings\n---\n",
    });
    expect(ids(withChapter.lines)).toContain(
      "Reading list/Merritt 2008.md -> Chapters/4 Findings.md",
    );
  });
});

describe("the map of a project", () => {
  const withMore: Record<string, string> = {
    ...pages,
    "Chapters/4 Findings.md":
      "---\ntitle: 4 Findings\n---\nSee [[Calibration]] and ![the chart](../attachments/chart.png) and [the scan](../attachments/scan.pdf).\n",
  };
  const files = [
    "attachments/chart.png",
    "attachments/scan.pdf",
    "attachments/unused.pdf",
  ];

  it("draws lines to files only when asked", () => {
    expect(projectGraph(withMore).dots.some((dot) => dot.kind === "file")).toBe(false);
    const graph = projectGraph(withMore, { files });
    expect(ids(graph.lines.filter((line) => line.kind === "file"))).toEqual([
      "Chapters/4 Findings.md -> attachments/chart.png",
      "Chapters/4 Findings.md -> attachments/scan.pdf",
    ]);
    expect(graph.dots.find((dot) => dot.id === "attachments/scan.pdf")?.label).toBe(
      "scan.pdf",
    );
  });

  it("marks two pages that link to each other", () => {
    const line = projectGraph(pages).lines.find(
      (l) =>
        l.from === "Chapters/2 Trust in automation.md" &&
        l.to === "Concepts/Calibration.md",
    );
    expect(line?.both).toBe(true);
  });

  it("shows works, files and pages without links on request", () => {
    const graph = projectGraph(withMore, { files });
    const all = showGraph(graph, { works: true, files: true, lonely: true });
    expect(all.dots).toHaveLength(graph.dots.length);
    const plain = showGraph(graph, { works: false, files: false, lonely: false });
    expect(plain.dots.some((dot) => dot.kind !== "page")).toBe(false);
    expect(plain.dots.some((dot) => dot.id === "Lonely.md")).toBe(false);
    expect(
      plain.lines.every(
        (line) => line.kind !== "cites" || !line.to.startsWith("work:"),
      ),
    ).toBe(true);
  });

  it("colors entries by a choice field of their database", () => {
    const fields = colorFields(pages);
    expect(fields.map((color) => `${color.name}: ${color.field.key}`)).toEqual([
      "Reading list: status",
    ]);
    const graph = projectGraph(pages);
    const dot = (id: string) => graph.dots.find((d) => d.id === id)!;
    expect(colorValue(dot("Reading list/Lee and See 2004.md"), fields[0])).toBe("Read");
    expect(colorValue(dot("Lonely.md"), fields[0])).toBeNull();
  });

  it("points out pages nothing links to, works cited once and unused entries", () => {
    const graph = projectGraph(withMore);
    const labels = (question: Parameters<typeof pointOut>[1]) =>
      pointOut(graph, question).map((dot) => dot.label);
    expect(labels({ kind: "unlinked" })).toEqual(["Lonely", "Reading list"]);
    expect(labels({ kind: "cited-once" })).toEqual(["Hoff and Bashir 2015"]);
    expect(labels({ kind: "unused", database: "Reading list.md" })).toEqual([
      "Merritt 2008",
    ]);
  });

  it("lists what a dot is tied to, the pages that use it first", () => {
    const ties = tiesOf(projectGraph(pages), "Reading list/Lee and See 2004.md");
    expect(ties.map((tie) => [tie.dot.label, tie.kind, tie.in])).toEqual([
      ["2 Trust in automation", "cites", true],
      ["Calibration", "cites", true],
    ]);
  });
});

describe("neighbourhood", () => {
  const graph = projectGraph(pages);

  it("keeps the dots one step away, with their tie to the middle", () => {
    const near = neighbourhood(graph, "Concepts/Calibration.md", 1);
    expect(near.dots.map((dot) => dot.id).sort()).toEqual(
      [
        "Chapters/2 Trust in automation.md",
        "Concepts/Calibration.md",
        "Reading list/Lee and See 2004.md",
      ].sort(),
    );
    expect(near.roles).toEqual({
      "Concepts/Calibration.md": "center",
      "Chapters/2 Trust in automation.md": "linked-from",
      "Reading list/Lee and See 2004.md": "cites",
    });
  });

  it("reaches further with two steps", () => {
    const near = neighbourhood(graph, "Concepts/Calibration.md", 2);
    expect(near.roles["work:key:hoff2015"]).toBe("further");
  });
});

describe("workLabel", () => {
  it("names a work by its authors and year", () => {
    const ref = { ...emptyReference("x"), year: "2016" };
    expect(workLabel({ ...ref, author: ["Schaefer, K."] })).toBe("Schaefer 2016");
    expect(workLabel({ ...ref, author: ["A, B.", "C, D.", "E, F."] })).toBe(
      "A et al. 2016",
    );
    expect(workLabel({ ...ref, title: "Untitled report" })).toBe(
      "Untitled report 2016",
    );
    expect(workLabel(emptyReference("key-only"))).toBe("key-only");
  });
});

describe("layoutGraph", () => {
  const graph = projectGraph(pages);
  const box = { width: 400, height: 300 };

  it("places every dot inside the box, the same way each time", () => {
    const placed = layoutGraph(graph, { ...box, center: "Concepts/Calibration.md" });
    expect(placed.size).toBe(graph.dots.length);
    for (const { x, y } of placed.values()) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(box.width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(box.height);
    }
    expect(placed.get("Concepts/Calibration.md")).toMatchObject({ x: 200, y: 150 });
    expect(layoutGraph(graph, box)).toEqual(layoutGraph(graph, box));
  });

  it("keeps dots near where they were", () => {
    const before = layoutGraph(graph, box);
    const after = layoutGraph(graph, { ...box, start: before });
    for (const [id, { x, y }] of after) {
      const was = before.get(id)!;
      expect(Math.hypot(x - was.x, y - was.y)).toBeLessThan(40);
    }
  });

  it("puts names where they don't overlap, and keeps the ones asked for", () => {
    const placed = new Map([
      ["a", { x: 100, y: 100, r: 6 }],
      ["b", { x: 104, y: 104, r: 6 }],
    ]);
    const labels = placeLabels(
      [
        { id: "a", text: "A long name here", size: 12 },
        { id: "b", text: "Another long name", size: 12 },
      ],
      placed,
      { width: 140, height: 200 },
      new Set(["b"]),
    );
    expect(labels.has("b")).toBe(true);
  });
});
