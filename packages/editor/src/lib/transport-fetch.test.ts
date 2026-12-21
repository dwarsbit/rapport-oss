import { describe, expect, it } from "vitest";
import { transportFetch, type Body } from "./account";

describe("transportFetch", () => {
  it("sends a fetch through a transport and answers with its body", async () => {
    const sent: Array<[string, string, Body]> = [];
    const fetch = transportFetch(async (method, path, body) => {
      sent.push([method, path, body]);
      return { status: 200, body: 'data: {"type":"done"}\n\n' };
    });
    const res = await fetch("/api/assistant/turn", {
      method: "POST",
      body: JSON.stringify({ app: "cursive" }),
    });
    expect(sent).toEqual([
      ["POST", "/api/assistant/turn", { json: { app: "cursive" } }],
    ]);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(await res.text()).toBe('data: {"type":"done"}\n\n');
  });

  it("keeps the server's refusal", async () => {
    const fetch = transportFetch(async () => ({
      status: 402,
      body: '{"error":"plus_needed"}',
    }));
    const res = await fetch("/api/assistant/turn", { method: "POST", body: "{}" });
    expect(res.status).toBe(402);
  });
});
