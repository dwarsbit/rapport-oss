import {
  startTask,
  type AskTurn,
  type TaskAnswer,
  type TaskInfo,
  type TaskRequest,
} from "@scholarkit/account-menu";
import { errorFromServer, errorMessage } from "./transport";
import type { ChatMessage, SendTurn, ToolSpec } from "./types";

/**
 * The assistant's work in the background (`startTask` in @scholarkit/account-menu): on our model
 * the server does it, and it goes on while the app is closed. On a model of the person's own the
 * app asks it, for as long as the app is open.
 */

/** A model of the person's own, as a task asks it. */
const askWith =
  (send: SendTurn): AskTurn =>
  (turn, signal) =>
    send(
      turn.messages as ChatMessage[],
      (turn.tools ?? []) as ToolSpec[],
      () => {},
      signal,
      turn.size === "small" ? { small: true } : undefined,
    );

/** Starts a task, on `own` when the person set up a model. Rejects with why not, for the person. */
export async function startWork(
  request: TaskRequest,
  own: SendTurn | null,
): Promise<TaskInfo> {
  try {
    return await startTask(request, own ? askWith(own) : undefined);
  } catch (error) {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (typeof code !== "string") throw error;
    const known = errorFromServer(code, typeof message === "string" ? message : "");
    // What the server says of a task itself is in its own words.
    throw new Error(known.code === "failed" ? known.message : errorMessage(known), {
      cause: error,
    });
  }
}

/** The text of an answer; null for one that isn't in, or that the model didn't give. */
export const answerText = (answer: TaskAnswer | null | undefined): string | null =>
  answer && "reply" in answer ? answer.reply.content : null;
