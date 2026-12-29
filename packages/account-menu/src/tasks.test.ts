// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectTasks,
  currentTasks,
  dismissTask,
  forgetTasks,
  putOff,
  startTask,
  stopTask,
  taskResult,
  tryTaskAgain,
  type AskTurn,
  type TaskInfo,
  type TaskRequest,
} from "./tasks";

const info = (id: string, more: Partial<TaskInfo> = {}): TaskInfo => ({
  id,
  app: "cursive",
  kind: "citations",
  name: "Review",
  place: {},
  state: "running",
  done: 0,
  total: 1,
  problem: null,
  startedAt: "2027-01-01T10:00:00.000Z",
  endedAt: null,
  later: false,
  ...more,
});
const request = (...questions: string[]): TaskRequest => ({
  app: "cursive",
  kind: "fill",
  name: "Sample",
  data: { field: "sample" },
  work: {
    kind: "turns",
    turns: questions.map((content) => ({ messages: [{ role: "user", content }] })),
  },
});
const ids = () => currentTasks().map(({ id }) => id);
const states = () => currentTasks().map(({ state, done }) => `${state} ${done}`);

let answer: TaskInfo[];
const call = vi.fn((method: string, path: string) =>
  Promise.resolve(
    method === "GET" && path === "/api/tasks"
      ? { tasks: answer }
      : method === "POST" && path === "/api/tasks"
        ? info("new")
        : undefined,
  ),
);
/** How often the list of tasks was asked for; the notifications ask over the same server. */
const listed = () => call.mock.calls.filter(([, path]) => path === "/api/tasks").length;
const stops: (() => void)[] = [];
const connect = () => {
  const stop = connectTasks({ call, live: false });
  stops.push(stop);
  return stop;
};

beforeEach(() => {
  vi.useFakeTimers();
  call.mockClear();
  answer = [];
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  forgetTasks();
  vi.useRealTimers();
});

describe("the account's tasks", () => {
  it("lists what is ready first, and asks again sooner while something runs", async () => {
    answer = [
      info("a"),
      info("b", { state: "done", done: 1, endedAt: "2027-01-01T11:00:00.000Z" }),
    ];
    connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(ids()).toEqual(["b", "a"]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(listed()).toBe(2);
    answer = [];
    await vi.advanceTimersByTimeAsync(5_000);
    expect(ids()).toEqual([]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(listed()).toBe(3);
  });

  it("starts, stops and dismisses on the server", async () => {
    connect();
    await vi.advanceTimersByTimeAsync(0);
    await startTask(request("q"));
    expect(ids()).toEqual(["new"]);
    await putOff(["new"]);
    expect(call).toHaveBeenLastCalledWith("POST", "/api/tasks/new/later");
    expect(currentTasks()[0]!.later).toBe(true);
    // Nothing is in yet, so there is nothing to keep.
    await stopTask("new");
    expect(call).toHaveBeenLastCalledWith("POST", "/api/tasks/new/stop");
    expect(ids()).toEqual([]);
    await dismissTask("new");
    expect(call).toHaveBeenLastCalledWith("DELETE", "/api/tasks/new");
  });

  it("reads the list again when the app connects anew while it is being read", async () => {
    answer = [info("a")];
    connect()();
    connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(ids()).toEqual(["a"]);
  });

  it("forgets the account's tasks when it goes", async () => {
    answer = [info("a")];
    const stop = connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(ids()).toEqual(["a"]);
    stop();
    expect(ids()).toEqual([]);
  });
});

describe("work on one's own model", () => {
  const reply = (content: string) => ({ role: "assistant" as const, content });
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("keeps the answers in order, as the server does", async () => {
    const ask: AskTurn = (turn) =>
      Promise.resolve(
        reply(`re: ${(turn.messages[0] as { content: string }).content}`),
      );
    const made = await startTask(request("a", "b", "c", "d"), ask);
    await settle();
    expect(states()).toEqual(["done 4"]);
    const result = await taskResult(made.id);
    expect(result.data).toEqual({ field: "sample" });
    expect(
      result.answers.map((one) => one && "reply" in one && one.reply.content),
    ).toEqual(["re: a", "re: b", "re: c", "re: d"]);
    await dismissTask(made.id);
    expect(ids()).toEqual([]);
    expect(call).not.toHaveBeenCalled();
  });

  it("fails with the model's own words, and goes on from there", async () => {
    let up = false;
    const ask: AskTurn = (turn) =>
      up || (turn.messages[0] as { content: string }).content === "a"
        ? Promise.resolve(reply("yes"))
        : Promise.reject(new Error("Ollama isn't running."));
    const made = await startTask(request("a", "b", "c"), ask);
    await settle();
    expect(states()).toEqual(["failed 1"]);
    expect(currentTasks()[0]!.problem?.message).toBe("Ollama isn't running.");
    up = true;
    await tryTaskAgain(made.id);
    await settle();
    expect(states()).toEqual(["done 3"]);
  });

  it("runs three at a time, and the next once one stops", async () => {
    const asked = vi.fn<AskTurn>(() => new Promise(() => {}));
    const [first] = [
      await startTask(request("1"), asked),
      await startTask(request("2"), asked),
      await startTask(request("3"), asked),
      await startTask(request("4"), asked),
    ];
    await settle();
    expect(asked).toHaveBeenCalledTimes(3);
    expect(states()).toEqual(["running 0", "running 0", "running 0", "queued 0"]);
    await stopTask(first!.id);
    expect(asked.mock.calls[0]![1].aborted).toBe(true);
    await settle();
    expect(states()).toEqual(["running 0", "running 0", "running 0"]);
  });
});
