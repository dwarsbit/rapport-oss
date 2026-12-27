// @vitest-environment happy-dom
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  firstYearDays,
  readStart,
  startHash,
  useProjectStart,
  type ProjectStart,
} from "./starts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("firstYearDays", () => {
  const on = (year: number, month: number, day: number) =>
    firstYearDays(new Date(year, month - 1, day)).starts;

  it("suggests the year that runs now", () => {
    expect(on(2026, 9, 1)).toBe("2026-09-01");
    expect(on(2027, 1, 1)).toBe("2026-09-01");
    expect(on(2027, 7, 4)).toBe("2026-09-01");
    expect(firstYearDays(new Date(2027, 1, 9))).toEqual({
      starts: "2026-09-01",
      ends: "2027-07-04",
    });
  });

  it("suggests the coming year once this one is over", () => {
    expect(on(2027, 7, 5)).toBe("2027-09-01");
    expect(on(2027, 8, 31)).toBe("2027-09-01");
  });
});

describe("startHash", () => {
  it("carries what a new project starts with", () => {
    const starts: ProjectStart[] = [
      {},
      { template: "lab-report" },
      { question: "Why do #loops & self-reference matter?\nAnd to whom?" },
      {
        year: {
          name: "Year 1",
          starts: "2026-09-01",
          ends: "2027-07-04",
          split: "blocks",
        },
      },
    ];
    for (const start of starts) expect(readStart(startHash(start))).toEqual(start);
  });

  it("isn't there for any other address", () => {
    expect(readStart("")).toBeNull();
    expect(readStart("#a-heading")).toBeNull();
    expect(readStart("#template=thesis")).toBeNull();
  });
});

describe("useProjectStart", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  async function open(hash: string, fill: (start: ProjectStart) => Promise<void>) {
    window.history.replaceState(null, "", `/projects/p1?page=a${hash}`);
    const host = document.createElement("div");
    const root = createRoot(host);
    const Page = () => {
      const state = useProjectStart("p1", fill);
      return <p>{typeof state === "string" ? state : state.problem}</p>;
    };
    await act(async () =>
      root.render(
        <StrictMode>
          <Page />
        </StrictMode>,
      ),
    );
    const text = host.textContent;
    await act(async () => root.unmount());
    return text;
  }

  it("fills a new project once, then takes the start out of the address", async () => {
    const fill = vi.fn(async () => {});
    expect(await open("#start=1&template=thesis", fill)).toBe("ready");
    expect(fill).toHaveBeenCalledExactlyOnceWith({ template: "thesis" });
    expect(window.location.search + window.location.hash).toBe("?page=a");
  });

  it("opens any other project as it is", async () => {
    const fill = vi.fn(async () => {});
    expect(await open("#a-heading", fill)).toBe("ready");
    expect(fill).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#a-heading");
  });

  it("says what went wrong and keeps the start for another try", async () => {
    const fill = () => Promise.reject(new Error("No connection."));
    expect(await open("#start=1", fill)).toBe("No connection.");
    expect(window.location.hash).toBe("#start=1");
  });

  it("leaves a project that is gone to the app", async () => {
    const fill = () =>
      Promise.reject(Object.assign(new Error("Gone"), { status: 404 }));
    expect(await open("#start=1", fill)).toBe("ready");
  });
});
