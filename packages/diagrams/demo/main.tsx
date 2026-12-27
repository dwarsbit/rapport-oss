import { ContextMenuHost, TooltipHost } from "@scholarkit/menu";
import { createRoot } from "react-dom/client";
import {
  DiagramDialog,
  DiagramEditor,
  studyDesign,
  toJson,
  type DiagramAssistant,
  type EditorSession,
} from "../src";
import "./demo.css";
import { fakeModel } from "./model";

declare global {
  interface Window {
    /** For trying things from the console. */
    editor: EditorSession;
  }
}

const options = new URLSearchParams(window.location.search);
document.documentElement.classList.toggle("dark", options.get("theme") === "dark");
/** `?ask` answers with drafts that are ready; `?ask=no` shows the bar when it can't be used. */
const assistant: DiagramAssistant | undefined = options.has("ask")
  ? {
      send: () => fakeModel,
      blocked:
        options.get("ask") === "no"
          ? {
              words: "Drawing from text comes with Plus and Pro",
              action: { label: "See plans", onClick: () => {} },
            }
          : null,
    }
  : undefined;
createRoot(document.getElementById("root")!).render(
  <>
    {options.has("dialog") ? (
      <DiagramDialog
        name="Study design"
        source={options.has("empty") ? null : toJson(studyDesign())}
        onSave={async (svg) => console.info(svg)}
        onClose={() => window.location.replace("?")}
      />
    ) : (
      <DiagramEditor
        source={options.has("empty") ? null : toJson(studyDesign())}
        assistant={assistant}
        text={options.get("text") ?? undefined}
        onReady={(session) => (window.editor = session)}
        onChange={() => {}}
      />
    )}
    <ContextMenuHost />
    <TooltipHost />
  </>,
);
