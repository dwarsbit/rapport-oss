import { describe, expect, it } from "vitest";
import { pageAddress } from "./addresses";
import { madeIn, withoutWork, workInDark, workPage } from "./work";

describe("work of the small apps", () => {
  it("knows the app by the end of the name", () => {
    expect(madeIn("attachments/Ends in 01.automata.svg")?.name).toBe("Automata");
    expect(madeIn("attachments/Study design.figure.svg")?.name).toBe("Figure");
    expect(madeIn("attachments/Photo.svg")).toBeNull();
    expect(workPage("p1", "attachments/Photo.svg")).toBeNull();
  });

  it("opens on the app's own host, from a page or a desktop app's server", () => {
    const page = workPage("p1", "attachments/Ends in 01.automata.svg")!;
    const address =
      "https://automata.scholarkit.app/?project=p1&file=attachments%2FEnds%20in%2001.automata.svg";
    expect(pageAddress(page, "https://cursive.scholarkit.app/projects/p1")).toBe(
      address,
    );
    expect(pageAddress(page, "https://app.scholarkit.app")).toBe(address);
    expect(
      pageAddress(workPage("p1", "a.figure.svg")!, "https://binder.scholarkit.app/"),
    ).toBe("https://figure.scholarkit.app/?project=p1&file=a.figure.svg");
  });

  it("takes the work out of a picture, and nothing else", () => {
    const text = '<text data-automata="kept">a > b</text></svg>';
    expect(
      withoutWork(
        `<svg data-automata="eJx-_9" width="9" data-figure='{"items":[{"text":"a > b"}]}'>${text}`,
      ),
    ).toBe(`<svg width="9">${text}`);
    expect(
      withoutWork(
        '<svg width="9">\n<metadata>formula-sheet:eJx+/9==</metadata>\n<path/></svg>',
      ),
    ).toBe('<svg width="9">\n<path/></svg>');
    expect(
      withoutWork(
        '<svg width="9"><metadata>scholarkit-chart:eJx+/9==</metadata>\n<path/></svg>',
      ),
    ).toBe('<svg width="9"><path/></svg>');
    expect(
      withoutWork(
        '<svg width="9"><metadata>scholarkit-molecule:eJx+/9==</metadata>\n<path/></svg>',
      ),
    ).toBe('<svg width="9"><path/></svg>');
    expect(
      withoutWork(`<svg data-logic="eJx" data-part="tree" width="9">${text}`),
    ).toBe(`<svg width="9">${text}`);
  });

  it("shows a picture in light lines on a dark page, and leaves others alone", () => {
    const marks =
      '<rect fill="#ffffff"/><path stroke="#111111"/><text fill="#111111">fill="x"</text><path fill="#123456"/>';
    expect(workInDark(`<svg data-logic="eJx">${marks}</svg>`)).toBe(
      '<svg data-logic="eJx"><rect fill="none"/><path stroke="#ece9ee"/><text fill="#ece9ee">fill="x"</text><path fill="#123456"/></svg>',
    );
    expect(workInDark(`<svg data-figure="eJx">${marks}</svg>`)).toBeNull();
    expect(
      workInDark(
        '<svg><metadata>scholarkit-molecule:eNq</metadata><rect fill="#fff"/><text fill="#C4311F">O</text></svg>',
      ),
    ).toBe(
      '<svg><metadata>scholarkit-molecule:eNq</metadata><rect fill="none"/><text fill="#ff8e7c">O</text></svg>',
    );
    expect(workInDark("not a picture")).toBeNull();
  });
});
