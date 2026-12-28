import type { Editor } from "@tiptap/core";
import { t } from "@scholarkit/i18n";
import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { pageTables } from "../editor/page-tables";
import { useWorkspace, type ChartEdit, type TableChange } from "../lib/workspace";

/** How long someone pauses in a table before its charts are looked at. */
const PAUSE_MS = 900;

/** Under a chart: its table in the page changed since, with what to do about it. */
export function TableChanged({
  editor,
  path,
  onUpdated,
}: {
  editor: Editor;
  path: string;
  onUpdated: (change: ChartEdit | null) => void;
}) {
  const { charts, databases, filesVersion } = useWorkspace();
  const [change, setChange] = useState<TableChange | null>(null);
  const [busy, setBusy] = useState(false);
  const host = useRef(charts);
  useEffect(() => {
    host.current = charts;
  });

  useEffect(() => {
    let gone = false;
    let looked = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      if (gone || editor.isDestroyed) return;
      const tables = pageTables(editor.state.doc, databases);
      const now = JSON.stringify(tables);
      if (now === looked) return;
      looked = now;
      void host.current?.changed(path, tables).then(
        (found) => {
          if (!gone && now === looked) setChange(found);
        },
        // A chart that can't be read says so itself.
        () => {},
      );
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(look, PAUSE_MS);
    };
    soon();
    editor.on("update", soon);
    return () => {
      gone = true;
      clearTimeout(timer);
      editor.off("update", soon);
    };
  }, [editor, path, databases, filesVersion]);

  if (!change) return null;
  const act = (what: () => Promise<void>) => {
    setBusy(true);
    void what().finally(() => {
      setBusy(false);
      setChange(null);
    });
  };
  return (
    <div className="chart-changed" role="status" contentEditable={false}>
      <RefreshCw aria-hidden />
      <span>
        {change.tested
          ? t("The table has changed, so this chart and its test are out of date.")
          : t("The table has changed since this chart was made.")}
      </span>
      <button type="button" disabled={busy} onClick={() => act(change.keep)}>
        {t("Keep as it is")}
      </button>
      <button
        type="button"
        className="is-primary"
        disabled={busy}
        onClick={() => act(async () => onUpdated(await change.update()))}
      >
        {t("Update chart")}
      </button>
    </div>
  );
}
