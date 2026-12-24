import { describe, expect, it } from "vitest";
import { pageAddress } from "./addresses";
import { madeIn, withoutWork, workPage } from "./work";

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
  });
});
