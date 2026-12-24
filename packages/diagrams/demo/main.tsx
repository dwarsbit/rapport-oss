import { ContextMenuHost, TooltipHost } from "@scholarkit/menu";
import { createRoot } from "react-dom/client";
import {
  DiagramDialog,
  DiagramEditor,
  studyDesign,
  toJson,
  type EditorSession,
} from "../src";
import "./demo.css";

declare global {
  interface Window {
    /** For trying things from the console. */
    editor: EditorSession;
  }
}

const options = new URLSearchParams(window.location.search);
document.documentElement.classList.toggle("dark", options.get("theme") === "dark");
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
        onReady={(session) => (window.editor = session)}
        onChange={() => {}}
      />
    )}
    <ContextMenuHost />
    <TooltipHost />
  </>,
);
