// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AgreementBanner,
  AgreementNotice,
  AgreementProvider,
  useAgreement,
  type AgreementClient,
  type AgreementStanding,
} from "./Agreement";
import { countriesIn, likelyCountry } from "./countries";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
  root = null;
});

const none: AgreementStanding = {
  needed: true,
  covered: false,
  version: "1",
  agreement: null,
  update: null,
  asked: null,
};
const accepted: NonNullable<AgreementStanding["agreement"]> = {
  id: "a",
  version: "1",
  party: "institution",
  institution: "Example University",
  country: "NL",
  signerName: "Sam Jansen",
  signerRole: "Lecturer",
  signerEmail: "sam@uni.example",
  acceptedAt: "2027-02-03T10:00:00Z",
  endedAt: null,
  deletesAt: null,
};
const asked: NonNullable<AgreementStanding["asked"]> = {
  name: "Mila de Boer",
  email: "mila@uni.example",
  institution: "Example University",
  country: "NL",
  message: "",
  sentAt: "2027-02-02T10:00:00Z",
  url: "https://account.example/agreement/x",
  declinedAt: null,
};

function client(start: AgreementStanding, after: AgreementStanding = start) {
  const change = () => vi.fn(async () => after);
  return {
    get: vi.fn(async () => start),
    text: vi.fn(async () => ({
      version: "1",
      draft: false,
      date: "2027-02-01",
      title: "Processor agreement",
      parties: "Between you and us.",
      sections: [
        {
          heading: "1. What this covers",
          blocks: [
            { kind: "text" as const, text: "Everything." },
            { kind: "table" as const, head: ["What"], rows: [["Names"]] },
          ],
        },
      ],
      changes: [],
    })),
    accept: change(),
    ask: change(),
    askAgain: change(),
    withdraw: change(),
    end: change(),
  } satisfies AgreementClient;
}

async function mount(
  api: AgreementClient,
  { off, outer = () => {} }: { off?: boolean; outer?: () => void } = {},
) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <AgreementProvider client={api} name="Sam Jansen" openPdf={() => {}} off={off}>
        <AgreementBanner />
        {/* The apps show the notice inside a form of their own. */}
        <form onSubmit={outer}>
          <AgreementNotice about="students" />
        </form>
      </AgreementProvider>,
    ),
  );
}
const button = (text: string) =>
  [...document.querySelectorAll("button")].find((one) =>
    one.textContent?.includes(text),
  )!;
const click = (text: string) => act(async () => button(text).click());
const type = (label: string, value: string) =>
  act(async () => {
    const field = [...document.querySelectorAll<HTMLLabelElement>("label")]
      .find((one) => one.firstElementChild?.textContent === label)!
      .querySelector<HTMLInputElement>("input, select, textarea")!;
    const proto = Object.getPrototypeOf(field) as object;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, value);
    field.dispatchEvent(
      new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }),
    );
  });
const submit = () =>
  act(async () => {
    document
      .querySelector("dialog form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

describe("the processor agreement", () => {
  it("is read and accepted from the notice, which goes then", async () => {
    const api = client(none, { ...none, covered: true, agreement: accepted });
    const outer = vi.fn();
    await mount(api, { outer });
    expect(document.body.textContent).toContain(
      "Student accounts need a processor agreement",
    );
    await click("Read and accept");
    expect(document.querySelector("dialog")!.textContent).toContain("Everything.");
    await type("University or school", "Example University");
    await type("Country", "NL");
    await type("Your role", "Lecturer");
    expect(document.querySelector("dialog")!.textContent).toContain(
      "I may accept this agreement for Example University.",
    );
    await submit();
    expect(api.accept).toHaveBeenCalledWith({
      party: "institution",
      institution: "Example University",
      country: "NL",
      name: "Sam Jansen",
      role: "Lecturer",
      authority: true,
      version: "1",
    });
    expect(outer).not.toHaveBeenCalled();
    expect(document.querySelector("dialog")).toBeNull();
    expect(document.querySelector(".agreement-notice")).toBeNull();
  });

  it("can be accepted by a teacher on their own", async () => {
    const api = client(none);
    await mount(api);
    await click("Read and accept");
    await act(async () =>
      document.querySelectorAll<HTMLInputElement>("dialog [type=radio]")[1]!.click(),
    );
    await type("Country", "BE");
    await submit();
    expect(api.accept).toHaveBeenCalledWith({
      party: "self",
      country: "BE",
      name: "Sam Jansen",
      authority: true,
      version: "1",
    });
  });

  it("asks someone else, and says whom it waits for", async () => {
    const api = client(none, { ...none, asked });
    await mount(api);
    await click("Someone else has to accept it");
    await type("Their name", "Mila de Boer");
    await type("Their email", "mila@uni.example");
    await type("University or school", "Example University");
    await type("Country", "NL");
    await submit();
    expect(api.ask).toHaveBeenCalledWith({
      name: "Mila de Boer",
      email: "mila@uni.example",
      institution: "Example University",
      country: "NL",
      message: "",
    });
    expect(document.body.textContent).toContain("Waiting for Mila de Boer");
    await click("Send again");
    expect(document.body.textContent).toContain("Sent again.");
    await click("Cancel request");
    expect(api.withdraw).toHaveBeenCalled();
  });

  it("says why accepting failed, and keeps the form", async () => {
    const api = client(none);
    api.accept.mockRejectedValueOnce(new Error("The agreement has a newer version."));
    await mount(api);
    await click("Read and accept");
    await submit();
    expect(document.querySelector("dialog [role=alert]")!.textContent).toBe(
      "The agreement has a newer version.",
    );
  });

  it("tells who declined, and offers to ask someone else", async () => {
    await mount(
      client({ ...none, asked: { ...asked, declinedAt: "2027-02-03T10:00:00Z" } }),
    );
    expect(document.body.textContent).toContain(
      "Mila de Boer declined the processor agreement",
    );
    expect(button("Someone else has to accept it")).toBeTruthy();
  });

  it("has a banner until a newer version is accepted, and no notice in the meantime", async () => {
    const update = {
      changes: ["Annex C is longer."],
      acceptBy: "2027-04-01T10:00:00Z",
    };
    await mount(
      client({ ...none, covered: true, version: "2", agreement: accepted, update }),
    );
    expect(document.querySelector(".agreement-banner")!.textContent).toContain(
      "Accept it before April 1, 2027",
    );
    expect(document.querySelector(".agreement-notice")).toBeNull();
    await click("See what changed");
    expect(document.querySelector(".agreement-changes")!.textContent).toContain(
      "Annex C is longer.",
    );
    // Filled in from the last one.
    expect(
      document.querySelector<HTMLInputElement>("[autocomplete=organization]")!.value,
    ).toBe("Example University");
  });

  it("asks nothing where there are no student accounts", async () => {
    const api = client(none);
    await mount(api, { off: true });
    expect(api.get).not.toHaveBeenCalled();
    expect(document.querySelector(".agreement-notice")).toBeNull();
  });

  it("gives what is inside where the teacher is with it", async () => {
    const api = client({ ...none, covered: true, agreement: accepted });
    const Inside = () => {
      const { standing } = useAgreement();
      return <i>{standing?.agreement?.institution}</i>;
    };
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () =>
      root!.render(
        <AgreementProvider client={api} name="Sam" openPdf={() => {}}>
          <Inside />
        </AgreementProvider>,
      ),
    );
    expect(host.textContent).toBe("Example University");
  });
});

describe("countries", () => {
  it("are in the language's order", () => {
    const dutch = countriesIn("nl");
    expect(dutch.find((one) => one.code === "NL")!.name).toBe("Nederland");
    expect(dutch.length).toBeGreaterThan(240);
    expect(dutch[0]!.name < dutch[5]!.name).toBe(true);
  });

  it("are guessed from the browser's language, but not from plain US English", () => {
    expect(likelyCountry(["nl-NL", "en"])).toBe("NL");
    expect(likelyCountry(["en-US", "de-AT"])).toBe("AT");
    expect(likelyCountry(["en-US", "nl"])).toBe("");
  });
});
