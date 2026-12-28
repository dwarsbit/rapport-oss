import { describe, expect, it } from "vitest";
import { AccountServer, ServerError, type Transport, type Usage } from "./account";

const usage: Usage = {
  plan: "free",
  storage: { usedBytes: 42_500, limitBytes: 100_000_000 },
  compile: { usedPercent: 1, resetsAt: "2026-11-26T00:00:00.000Z" },
  reviewLinks: { count: 1, limit: 1 },
};

const server = (status: number, body: unknown) => {
  const calls: string[] = [];
  const send: Transport = async (method, path) => {
    calls.push(`${method} ${path}`);
    return { status, body: JSON.stringify(body) };
  };
  return { client: new AccountServer(send, "cursive"), calls };
};

describe("AccountServer.usage", () => {
  it("asks for the account's usage", async () => {
    const { client, calls } = server(200, usage);
    expect(await client.usage()).toEqual(usage);
    expect(calls).toEqual(["GET /api/usage"]);
  });

  it("is null signed out, and from a server without plans", async () => {
    expect(await server(401, { error: "unauthorized" }).client.usage()).toBeNull();
    expect(await server(404, { error: "not_found" }).client.usage()).toBeNull();
  });

  it("passes on other errors", async () => {
    await expect(server(500, { error: "error" }).client.usage()).rejects.toBeInstanceOf(
      ServerError,
    );
  });
});

describe("a job on the server", () => {
  class Importer extends AccountServer {
    read = () => this.callAsJob<{ found: number }>("/api/x", { a: 1 }, "/api/jobs");
  }
  const answering = (answers: Array<[number, unknown]>) => {
    const calls: string[] = [];
    const send: Transport = async (method, path) => {
      calls.push(`${method} ${path}`);
      const [status, body] = answers.shift()!;
      return { status, body: typeof body === "string" ? body : JSON.stringify(body) };
    };
    return { client: new Importer(send, "waypoint"), calls };
  };

  it("is asked about until its answer is there", async () => {
    const job = { job: "j1", state: "running" };
    const { client, calls } = answering([
      [202, job],
      [202, job],
      [200, { found: 3 }],
    ]);
    expect(await client.read()).toEqual({ found: 3 });
    expect(calls).toEqual([
      "POST /api/x?respond=async",
      "GET /api/jobs/j1?wait=25",
      "GET /api/jobs/j1?wait=25",
    ]);
  });

  it("takes the answer of a server without jobs, and passes on a refusal", async () => {
    expect(await answering([[200, { found: 1 }]]).client.read()).toEqual({ found: 1 });
    await expect(
      answering([[403, { error: "plus_needed", message: "Get Plus." }]]).client.read(),
    ).rejects.toThrow("Get Plus.");
  });

  it("says what a proxy's error page means instead of its number", async () => {
    await expect(answering([[504, "<html>"]]).client.read()).rejects.toThrow(
      "This took too long. Try again in a minute.",
    );
    await expect(answering([[502, "<html>"]]).client.read()).rejects.toThrow(
      "Something went wrong on our side. Try again in a minute.",
    );
  });
});

describe("AccountServer.reportActivation", () => {
  const counting = (statuses: number[]) => {
    const calls: string[] = [];
    const send: Transport = async (method, path, body) => {
      calls.push(
        `${method} ${path} ${JSON.stringify(body && "json" in body ? body.json : undefined)}`,
      );
      return { status: statuses.shift() ?? 202, body: "{}" };
    };
    return { send, calls };
  };

  it("tells the server once a session, with the app's name only", async () => {
    const { send, calls } = counting([202]);
    const client = new AccountServer(send, "binder");
    await client.reportActivation();
    await client.reportActivation();
    await new AccountServer(send, "binder").reportActivation();
    expect(calls).toEqual(['POST /api/activation {"app":"binder"}']);
  });

  it("tries again after a refusal while signed out, and never throws", async () => {
    const { send, calls } = counting([401, 500, 202]);
    const client = new AccountServer(send, "waypoint");
    await client.reportActivation();
    await client.reportActivation();
    await client.reportActivation();
    expect(calls).toHaveLength(2);
  });
});
