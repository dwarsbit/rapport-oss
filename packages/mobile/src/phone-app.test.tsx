// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccountServer,
  ServerError,
  type Account,
} from "@scholarkit/editor/lib/account";
import type { DocCache } from "./offline-store";
import { NewProjectSheet } from "./NewProject";
import { aiAllowed, setAiAllowed } from "./ai-consent";
import { PhoneApp, type PhoneAccount, type PhoneProject } from "./PhoneApp";
import type { Resume } from "./ProjectList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const offline = () => Promise.reject(new ServerError(0, "offline", "No connection"));

const ADA = { id: "u", name: "Ada", email: "ada@example.com", plan: "free" } as Account;
const PROJECTS: PhoneProject[] = [
  {
    id: "old",
    name: "Course module",
    role: "owner",
    owner: { name: "Ada" },
    updatedAt: "2020-03-02T10:00:00Z",
  },
  {
    id: "new",
    name: "Thesis",
    role: "owner",
    owner: { name: "Ada" },
    updatedAt: "2020-05-02T10:00:00Z",
  },
  {
    id: "theirs",
    name: "Seminar handbook",
    role: "viewer",
    writable: false,
    owner: { name: "Noor" },
    updatedAt: "2020-04-02T10:00:00Z",
  },
];

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  cleared.mockClear();
});
afterEach(() => {
  act(() => root?.unmount());
  host.remove();
});

const cleared = vi.fn(async () => {});
const cache: DocCache = {
  get: async () => null,
  set: async () => {},
  remove: async () => {},
  ids: async () => [],
  clear: cleared,
};

async function start({
  side = {},
  resume,
  fill,
}: {
  side?: Partial<PhoneAccount>;
  resume?: Resume;
  fill?: (id: string) => Promise<void>;
} = {}) {
  const make = vi.fn(async (name: string) => ({ id: "made", name }));
  const account: PhoneAccount = {
    signedIn: async () => true,
    me: async () => ADA,
    signIn: async () => ADA,
    cancelSignIn: () => {},
    signOut: async () => {},
    projects: async () => PROJECTS,
    minVersion: async () => "0.0.0",
    ...side,
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <PhoneApp
        name="Cursive"
        icon={<svg />}
        tile={<svg />}
        version="1.0.0"
        account={account}
        kept={{
          docs: cache,
          server: { documentSync: vi.fn(), documentUpdate: vi.fn() },
        }}
        openStore={() => {}}
        rememberKey="last"
        words={{
          tagline: "Tagline",
          accountLine: "One account",
          opening: "Opening",
          openingList: "Opening the list",
          title: "Projects",
          listTitle: "Your projects",
          empty: "No projects yet",
          offline: "Still open.",
          create: "New project",
          resume: "Continue writing",
        }}
        resume={() => resume ?? null}
        menu={({ account: shown, onSignOut, onPlan }) => (
          <>
            <button type="button" onClick={() => onPlan("plus")}>
              {shown.name} on {shown.plan}
            </button>
            <button type="button" onClick={() => void onSignOut()}>
              Sign out
            </button>
          </>
        )}
        newProject={(sheet) => (
          <NewProjectSheet
            title="New project"
            placeholder="Lecture notes"
            create="Create project"
            make={make}
            fill={fill}
            {...sheet}
          />
        )}
      >
        {({ project, place, account: shown, onHome }) => (
          <button type="button" onClick={onHome}>
            {project.name} at {place ?? "the start"} on {shown.plan}
          </button>
        )}
      </PhoneApp>,
    );
    await tick(20);
  });
  return { make };
}

/** The screen that shows: the last of the stack, over the list it was opened from. */
const shown = () => host.querySelector(".phone-stack")?.lastElementChild?.textContent;

const press = async (label: string) => {
  const button = [...host.querySelectorAll("button")].find((one) =>
    one.textContent?.includes(label),
  );
  if (!button) throw new Error(`No button "${label}"`);
  await act(async () => {
    button.click();
    await tick(20);
  });
};
const type = async (value: string) => {
  const input = host.querySelector<HTMLInputElement>("[role=dialog] input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
      input,
      value,
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submit = () =>
  act(async () => {
    host
      .querySelector("[role=dialog] form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await tick(20);
  });

describe("the list of projects", () => {
  it("shows your own, the last edited first, then those shared with you", async () => {
    await start();
    const groups = [...host.querySelectorAll("section")].map((group) => [
      group.querySelector("h2")!.textContent,
      ...[...group.querySelectorAll("button")].map((row) => row.textContent),
    ]);
    expect(groups).toEqual([
      ["Your projects", "ThesisEdited May 2, 2020", "Course moduleEdited Mar 2, 2020"],
      ["Shared with you", "Seminar handbookFrom Noor · Can read"],
    ]);
  });

  it("goes on with what was last open", async () => {
    await start({
      resume: { project: "new", place: "Week 3.md", title: "Week 3", at: Date.now() },
    });
    expect(host.querySelector(".phone-resume")!.textContent).toBe(
      "Continue writingWeek 3Thesis · just now",
    );
    await press("Continue writing");
    expect(shown()).toBe("Thesis at Week 3.md on free");
  });

  it("has nothing to go on with in a project that went away", async () => {
    await start({ resume: { project: "gone", place: "a", title: "A", at: 1 } });
    expect(host.querySelector(".phone-resume")).toBeNull();
  });

  it("says so while there are none", async () => {
    await start({ side: { projects: async () => [] } });
    expect(host.textContent).toContain("No projects yet");
    expect(host.querySelectorAll("section")).toHaveLength(0);
  });

  it("keeps a plan bought on the list for the project opened next", async () => {
    await start();
    await press("Ada on free");
    await press("Thesis");
    expect(shown()).toBe("Thesis at the start on plus");
  });
});

describe("a new project", () => {
  it("is made with its name, filled and opened", async () => {
    const fill = vi.fn(async () => {});
    const { make } = await start({ fill });
    await press("New project");
    await submit();
    expect(make).not.toHaveBeenCalled();
    await type("  Philosophy of science ");
    await submit();
    expect(make).toHaveBeenCalledWith("Philosophy of science");
    expect(fill).toHaveBeenCalledWith("made");
    expect(host.textContent).toContain("Philosophy of science at the start");
    expect(localStorage.getItem("last")).toBe("made");
  });

  it("isn't made twice when filling it fails", async () => {
    const fill = vi
      .fn(async () => {})
      .mockRejectedValueOnce(new Error("The connection was lost."));
    const { make } = await start({ fill });
    await press("New project");
    await type("Notes");
    await submit();
    expect(host.querySelector("[role=alert]")!.textContent).toBe(
      "The connection was lost.",
    );
    await submit();
    expect(make).toHaveBeenCalledOnce();
    expect(fill).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("Notes at the start");
  });
});

describe("without a connection", () => {
  const again = async (side: Partial<PhoneAccount>) => {
    act(() => root?.unmount());
    host.remove();
    await start({ side });
  };

  it("starts with the account and projects the phone last knew", async () => {
    await start();
    await again({ me: offline, projects: offline });
    expect(host.textContent).toContain("You're offline.");
    expect(host.textContent).toContain("Course module");
    expect(
      [...host.querySelectorAll("button")].find((b) => b.textContent === "New project")!
        .disabled,
    ).toBe(true);
    await press("Thesis");
    expect(shown()).toBe("Thesis at the start on free");
  });

  it("asks again once the phone is back online", async () => {
    await start();
    let up = false;
    await again({
      me: () => (up ? Promise.resolve({ ...ADA, plan: "pro" }) : offline()),
      projects: () => (up ? Promise.resolve([PROJECTS[0]!]) : offline()),
    });
    up = true;
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await tick(20);
    });
    expect(host.textContent).not.toContain("You're offline.");
    expect(host.textContent).toContain("Ada on pro");
    expect(host.textContent).not.toContain("Thesis");
  });

  it("asks to sign in once the sign-in ended, and keeps only whose copies it holds", async () => {
    await start();
    await again({ me: async () => null });
    expect(host.textContent).toContain("One account");
    expect(Object.keys(localStorage)).toEqual(["scholarkit.phone.owner"]);
  });

  it("asks to sign in after signing out, also offline", async () => {
    await start();
    await press("Sign out");
    expect(host.textContent).toContain("One account");
    await again({ me: offline, projects: offline });
    expect(host.textContent).toContain("One account");
  });

  it("offers to try again when the phone knows no projects yet", async () => {
    let up = false;
    await start({
      side: { projects: () => (up ? Promise.resolve(PROJECTS) : offline()) },
    });
    expect(host.textContent).toContain("No connection");
    up = true;
    await press("Try again");
    expect(host.textContent).toContain("Your projects");
  });
});

describe("the account whose copies are on the phone", () => {
  const NOOR = {
    id: "n",
    name: "Noor",
    email: "noor@example.com",
    plan: "free",
  } as Account;
  const signInButton = () =>
    [...host.querySelectorAll("button")].find((one) => one.textContent === "Sign in")!;

  /** Ada was signed in and allowed AI; then her sign-in ended by itself. */
  async function afterAdaLeft(next: Account) {
    await start();
    setAiAllowed(true);
    act(() => root?.unmount());
    host.remove();
    cleared.mockClear();
    let signedIn = false;
    await start({
      side: {
        signedIn: async () => signedIn,
        me: async () => next,
        signIn: async () => ((signedIn = true), next),
      },
    });
    expect(cleared).not.toHaveBeenCalled();
    await act(async () => {
      signInButton().click();
      await tick(20);
    });
  }

  it("stay for the same account, with its yes to AI", async () => {
    await afterAdaLeft(ADA);
    expect(cleared).not.toHaveBeenCalled();
    expect(aiAllowed()).toBe(true);
    expect(host.textContent).toContain("Ada on free");
  });

  it("go before another account sees the app, and it is asked about AI itself", async () => {
    await afterAdaLeft(NOOR);
    expect(cleared).toHaveBeenCalledOnce();
    expect(aiAllowed()).toBe(false);
    expect(host.textContent).toContain("Noor on free");
  });

  it("stay when the server ends the sign-in, and the sign-in screen says so", async () => {
    let signedIn = true;
    await start({ side: { signedIn: async () => signedIn } });
    expect(host.textContent).toContain("Ada on free");
    // Any request of the app that the server answers with 401.
    const server = new AccountServer(
      async () => ({ status: 401, body: "" }),
      "cursive",
    );
    signedIn = false;
    await act(async () => {
      await server.projects().catch(() => {});
      await tick(20);
    });
    expect(signInButton()).toBeTruthy();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      "Your sign-in ended.",
    );
    expect(cleared).not.toHaveBeenCalled();
  });

  it("stays in the app when a 401 came while the sign-in still holds", async () => {
    await start();
    const server = new AccountServer(
      async () => ({ status: 401, body: "" }),
      "cursive",
    );
    await act(async () => {
      await server.projects().catch(() => {});
      await tick(20);
    });
    expect(host.textContent).toContain("Ada on free");
  });
});
