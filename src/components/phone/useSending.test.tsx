// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveQueue, type Sending } from "@/lib/queue";
import type { RapportServer } from "@/lib/server";

vi.mock("@/lib/phone-send", () => ({
  network: async () => ({ online: true, metered: false }),
  uploadPart: vi.fn(async () => {}),
  removeImport: vi.fn(async () => {}),
}));
vi.mock("@/lib/recorder", () => ({ recorder: { remove: vi.fn(async () => {}) } }));

import { uploadPart } from "@/lib/phone-send";
import { useSending } from "./useSending";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

const entry = (local: string): Sending => ({
  local,
  from: "recorder",
  details: {
    name: "Interview",
    binder: "b1",
    language: null,
    speakers: [],
    terms: [],
    keep: false,
    recorded: null,
  },
  parts: [{ path: `/r/${local}.m4a`, type: "audio/mp4", seconds: 60, size: 1000 }],
  marks: [],
  tries: 0,
  next: 0,
});

describe("sending the recordings on the phone", () => {
  let root: Root;
  let host: HTMLElement;
  let sending: ReturnType<typeof useSending>;
  const create = vi.fn(async () => ({ id: "remote-1", binder: null }));
  const server = { create, recording: vi.fn(), remove: vi.fn() };

  function Phone({ held }: { held: (local: string) => boolean }) {
    sending = useSending({
      server: server as unknown as RapportServer,
      recordings: [],
      onSent: async () => {},
      keptOnPhone: async () => ["local-1"],
      held,
    });
    return null;
  }

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("scholarkit.ai-allowed", "yes");
    vi.clearAllMocks();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("sends what this account put on its way", async () => {
    saveQueue([entry("local-1")]);
    await act(async () => {
      root.render(<Phone held={() => false} />);
      await tick();
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(uploadPart).toHaveBeenCalledTimes(1);
    expect(sending.queue[0]?.parts[0]?.sent).toBe(true);
  });

  it("holds a recording that another account made, until this one sends it", async () => {
    saveQueue([entry("local-1")]);
    let held = true;
    await act(async () => {
      root.render(<Phone held={() => held} />);
      await tick();
    });
    expect(create).not.toHaveBeenCalled();
    expect(uploadPart).not.toHaveBeenCalled();
    expect(sending.queue).toHaveLength(1);

    // Sent here: what the other account asked for goes, and it is put on its way anew.
    held = false;
    await act(async () => {
      sending.forget("local-1");
      await sending.send(
        {
          id: "local-1",
          name: "Interview",
          started: 0,
          state: "stopped",
          seconds: 60,
          parts: entry("local-1").parts,
          marks: [],
        },
        "recorder",
        { ...entry("local-1").details, binder: "mine" },
      );
      await tick();
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]).toMatchObject([{ binder: "mine" }]);
  });
});
