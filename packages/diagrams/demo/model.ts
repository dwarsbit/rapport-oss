import type { AssistantReply, SendTurn } from "@scholarkit/assistant";
import { TRIALS } from "../src/draft/trials";

const call = (name: string, args: unknown): AssistantReply => ({
  role: "assistant",
  content: "",
  tool_calls: [
    {
      id: crypto.randomUUID(),
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Stands in for the model: it draws one of the trials when it gets their text, or their name. "slip"
 * makes a mistake with a number on purpose, and any other question adds a shape.
 */
export const fakeModel: SendTurn = async (messages, _tools, onText) => {
  await wait(400);
  const last = messages.at(-1)!;
  if (last.role === "tool") {
    const words = last.content.startsWith("Error")
      ? last.content
      : "I drew it from your text. It doesn’t say why people dropped out, so that isn’t in the diagram.";
    onText(words);
    return { role: "assistant", content: words };
  }
  const asked = last.content.split("\n\n[On the sheet now]")[0]!;
  const trial = Object.entries(TRIALS).find(
    ([name, { text }]) => asked.includes(text) || asked.startsWith(name),
  );
  if (!trial) {
    const [, near] = /^- (\S+) \[step\]/m.exec(last.content) ?? [];
    return call("change_diagram", {
      add: [{ id: `n${messages.length}`, is: "side", text: asked.slice(0, 80) }],
      arrows: near ? [{ from: near, to: `n${messages.length}` }] : [],
    });
  }
  const [, { draft }] = trial;
  const slip = asked.includes("slip");
  const shapes = draft.shapes.map((one) =>
    slip && one.id === "ca" ? { ...one, text: "Analyzed (n = 144)" } : one,
  );
  return call("draw_diagram", { ...draft, shapes });
};
