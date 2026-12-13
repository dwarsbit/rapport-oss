import { describe, expect, it } from "vitest";
import { countLatexWords, pageWords, totalWords } from "./index.js";

describe("words", () => {
  it("counts a Cursive page without its front matter, citations or references", () => {
    expect(
      pageWords(
        "---\ntitle: Essay\ndue: 26 March\n---\n\n## Introduction\n\nPredictive brains [@clark2013] *matter*.\n\n```bibliography\n- key: clark2013\n```\n",
      ),
    ).toBe(4);
    expect(pageWords("---\ntitle: Empty\n---\n")).toBe(0);
  });

  it("counts a Polemic source's body, with suggestions accepted", () => {
    const source = [
      "\\documentclass{article}",
      "\\title{Not counted}",
      "\\begin{document}",
      "\\maketitle",
      "% A comment is not counted.",
      "\\section{Introduction}",
      "Brains \\added[id=A]{predict} \\deleted[id=A]{guess} things.",
      "\\bibliography{references}",
      "\\end{document}",
    ].join("\n");
    expect(totalWords(countLatexWords(source))).toBe(4);
  });
});
