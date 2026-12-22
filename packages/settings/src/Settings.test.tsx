// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Segmented, Switch, ThemeTiles, type ThemeChoice } from "./controls";
import { Settings } from "./Settings";
import {
  matchScore,
  searchSections,
  SHARED_SECTIONS,
  visibleSections,
  type SectionDef,
} from "./sections";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

const row = (
  id: string,
  label: string,
  extra: Partial<SectionDef["cards"][0]["rows"][0]> = {},
) => ({
  id,
  label,
  control: null,
  ...extra,
});

const sections: SectionDef[] = [
  {
    id: "editor",
    label: "Editor",
    own: true,
    cards: [{ title: "Typing", rows: [row("braces", "Braces after ^ and _")] }],
  },
  {
    id: "updates",
    label: "Updates",
    cards: [
      { title: "Updates", rows: [row("auto", "Check for updates automatically")] },
    ],
  },
  {
    id: "general",
    label: "General",
    cards: [
      {
        title: "Projects",
        rows: [
          row("reopen", "Reopen the last project", {
            keywords: "startup launch",
            description: "On launch, open the project you worked on last.",
            note: "Only in the desktop app.",
          }),
          row("root", "Projects folder", { hidden: true }),
        ],
      },
      { title: "Hidden card", hidden: true, rows: [row("gone", "Gone")] },
    ],
  },
  {
    id: "appearance",
    label: "Appearance",
    cards: [
      { title: "Theme", rows: [row("theme", "Mode", { keywords: "light dark" })] },
    ],
  },
  { id: "account", label: "Account", hidden: true, cards: [] },
  {
    id: "compile",
    label: "Compile",
    own: true,
    cards: [{ title: "Where", rows: [row("where", "Where to compile")] }],
  },
];

describe("visibleSections", () => {
  it("puts the shared sections in the shared order and the app's own after them", () => {
    const { shared, own } = visibleSections(sections);
    expect(shared.map((s) => s.id)).toEqual(["general", "appearance", "updates"]);
    expect(own.map((s) => s.id)).toEqual(["editor", "compile"]);
    expect(SHARED_SECTIONS.indexOf("sources")).toBeLessThan(
      SHARED_SECTIONS.indexOf("account"),
    );
  });

  it("leaves out hidden cards and rows", () => {
    const general = visibleSections(sections).shared[0];
    expect(general?.cards.map((card) => card.title)).toEqual(["Projects"]);
    expect(general?.cards[0]?.rows.map((r) => r.id)).toEqual(["reopen"]);
  });

  it("leaves out a section with nothing left to show", () => {
    const empty: SectionDef[] = [
      {
        id: "general",
        label: "General",
        cards: [
          { title: "Language", hidden: true, rows: [row("language", "Language")] },
          { title: "Folder", rows: [row("root", "Projects folder", { hidden: true })] },
        ],
      },
      {
        id: "appearance",
        label: "Appearance",
        cards: [{ title: "Theme", rows: [row("theme", "Mode")] }],
      },
    ];
    expect(visibleSections(empty).shared.map((s) => s.id)).toEqual(["appearance"]);
  });
});

describe("search", () => {
  it("matches the letters in order, at word starts first", () => {
    expect(matchScore("dark mode", "Theme · light dark mode")).not.toBeNull();
    expect(matchScore("mode dark", "Theme · light dark mode")).not.toBeNull();
    expect(matchScore("drk", "light dark")).toBeNull();
    expect(matchScore("ark", "light dark")).not.toBeNull();
    expect(matchScore("dark", "dark mode")!).toBeGreaterThan(
      matchScore("dark", "a darker mode")!,
    );
    expect(matchScore("dark", "dark mode")!).toBeGreaterThan(
      matchScore("ark", "dark mode")!,
    );
    expect(matchScore("(", "a (b)")).not.toBeNull();
  });

  it("finds rows by keyword and groups them by section in list order", () => {
    const { shared, own } = visibleSections(sections);
    const hits = searchSections([...shared, ...own], "startup");
    expect(hits.map((hit) => hit.section.id)).toEqual(["general"]);
    expect(hits[0]?.rows.map((r) => r.id)).toEqual(["reopen"]);
    expect(searchSections(shared, "   ")).toEqual([]);
  });
});

function Harness({
  start = "general",
  onClose,
}: {
  start?: string;
  onClose?: () => void;
}) {
  const [section, setSection] = useState(start);
  return (
    <Settings
      sections={sections}
      section={section}
      onSectionChange={setSection}
      app={{ name: "Polemic" }}
      footer="Polemic 1.0"
      onClose={onClose}
    />
  );
}

const items = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLButtonElement>(".sk-settings-item")].map(
    (button) => button.textContent,
  );

describe("Settings", () => {
  it("lists the sections in order, the app's own under its name", () => {
    const el = mount(<Harness />);
    expect(items(el)).toEqual([
      "General",
      "Appearance",
      "Updates",
      "Editor",
      "Compile",
    ]);
    expect(el.querySelector(".sk-settings-group")?.textContent).toBe("Polemic");
    expect(el.querySelector(".sk-settings-footer")?.textContent).toBe("Polemic 1.0");
    expect(el.querySelector("h3")?.textContent).toBe("General");
    expect(el.textContent).not.toContain("Projects folder");
  });

  it("keeps a row's explanation behind its info button, and its note in view", () => {
    const el = mount(<Harness />);
    expect(el.querySelector(".sk-settings-row-note")?.textContent).toBe(
      "Only in the desktop app.",
    );
    expect(el.textContent).not.toContain("On launch, open the project");
    const info = el.querySelector<HTMLButtonElement>(".sk-settings-info")!;
    expect(info.getAttribute("aria-label")).toBe("About “Reopen the last project”");
    expect(info.getAttribute("aria-expanded")).toBe("false");

    act(() => info.click());
    const tip = el.querySelector("[role=tooltip]");
    expect(tip?.textContent).toBe("On launch, open the project you worked on last.");
    expect(info.getAttribute("aria-expanded")).toBe("true");
    expect(info.getAttribute("aria-describedby")).toBe(tip?.id);

    act(() => {
      info.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(el.querySelector("[role=tooltip]")).toBeNull();

    act(() => info.click());
    expect(el.querySelector("[role=tooltip]")).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(el.querySelector("[role=tooltip]")).toBeNull();
  });

  it("opens a section from the list", () => {
    const el = mount(<Harness />);
    const editor = [
      ...el.querySelectorAll<HTMLButtonElement>(".sk-settings-item"),
    ].find((button) => button.textContent === "Editor");
    act(() => editor?.click());
    expect(el.querySelector("h3")?.textContent).toBe("Editor");
    expect(editor?.getAttribute("aria-current")).toBe("page");
    expect(el.querySelector(".sk-settings")?.getAttribute("data-view")).toBe("section");
  });

  it("shows the first section for one that isn't there", () => {
    const el = mount(<Harness start="account" />);
    expect(el.querySelector("h3")?.textContent).toBe("General");
  });

  it("searches every section, and says when nothing matches", () => {
    const el = mount(<Harness />);
    const input = el.querySelector<HTMLInputElement>("input[type=search]")!;
    const type = (value: string) =>
      act(() => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!;
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    type("dark");
    expect(el.querySelector(".sk-settings")?.getAttribute("data-view")).toBe("search");
    expect(el.querySelector("h3")?.textContent).toBe("Search results");
    expect(el.querySelector(".sk-settings-card-title")?.textContent).toBe("Appearance");
    expect(el.textContent).toContain("Mode");
    type("qqq");
    expect(el.querySelector(".sk-settings-empty")?.textContent).toBe(
      "No settings match “qqq”.",
    );
  });

  it("closes with the close button", () => {
    const onClose = vi.fn();
    const el = mount(<Harness onClose={onClose} />);
    act(() => el.querySelector<HTMLButtonElement>(".sk-settings-close")?.click());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("goes back to the list on a narrow screen", () => {
    const el = mount(<Harness />);
    expect(el.querySelector(".sk-settings")?.getAttribute("data-view")).toBe("list");
    act(() => el.querySelector<HTMLButtonElement>(".sk-settings-item")?.click());
    expect(el.querySelector(".sk-settings")?.getAttribute("data-view")).toBe("section");
    act(() => el.querySelector<HTMLButtonElement>(".sk-settings-back")?.click());
    expect(el.querySelector(".sk-settings")?.getAttribute("data-view")).toBe("list");
  });
});

describe("controls", () => {
  it("switches", () => {
    const onChange = vi.fn();
    const el = mount(<Switch checked={false} onChange={onChange} label="Spelling" />);
    const button = el.querySelector("button")!;
    expect(button.getAttribute("role")).toBe("switch");
    expect(button.getAttribute("aria-checked")).toBe("false");
    act(() => button.click());
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("switches on a click on the words of the label around it", () => {
    const onChange = vi.fn();
    const el = mount(
      <label>
        <Switch checked={false} onChange={onChange} />
        <span>Spelling</span>
      </label>,
    );
    act(() => el.querySelector("span")!.click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("picks one of a segmented choice, with the arrow keys too", () => {
    const onChange = vi.fn();
    const el = mount(
      <Segmented
        value="line"
        label="Shape"
        onChange={onChange}
        options={[
          { value: "line", label: "Line" },
          { value: "block", label: "Block" },
        ]}
      />,
    );
    const [line, block] = [...el.querySelectorAll("button")];
    expect(line?.getAttribute("aria-checked")).toBe("true");
    expect(block?.tabIndex).toBe(-1);
    act(() => block?.click());
    expect(onChange).toHaveBeenLastCalledWith("block");
    act(() => {
      line?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith("block");
  });

  it("draws Light, Dark and System as tiles", () => {
    const picked: ThemeChoice[] = [];
    const el = mount(
      <ThemeTiles value="system" onChange={(value) => picked.push(value)} />,
    );
    const tiles = [...el.querySelectorAll<HTMLButtonElement>(".sk-settings-tile")];
    expect(tiles.map((tile) => tile.textContent)).toEqual(["Light", "Dark", "System"]);
    expect(tiles[2]?.getAttribute("aria-checked")).toBe("true");
    expect(tiles[2]?.querySelectorAll(".sk-settings-tile-preview i")).toHaveLength(2);
    act(() => tiles[1]?.click());
    expect(picked).toEqual(["dark"]);
  });
});
