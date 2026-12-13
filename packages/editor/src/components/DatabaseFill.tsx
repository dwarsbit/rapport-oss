/* The assistant fills in a property for the entries a table shows, as suggestions to accept or reject. */
import { Check, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatNumber, t, tn } from "@scholarkit/i18n";
import {
  cellOf,
  cellText,
  fieldName,
  isFillable,
  type CellValue,
  type Entry,
  type Field,
  type FillValue,
} from "../lib/database";
import { Select } from "./Select";

export type { FillValue };

/** A fill in progress or done: the property, how far it got and what it proposes. */
export interface FillState {
  field: Field;
  /** Proposed values, by entry path. */
  proposed: Map<string, CellValue>;
  done: number;
  total: number;
  running: boolean;
  /** Entries the page didn't answer for. */
  unknown: number;
  problem: string | null;
}

const isBlank = (value: CellValue) =>
  value === null ||
  value === "" ||
  (Array.isArray(value) && value.length === 0) ||
  value === false;

/** How many fills run at once. */
const AT_ONCE = 3;

/** Runs a fill and keeps its suggestions until they are accepted or rejected. */
export function useFill(fill: FillValue | undefined) {
  const [state, setState] = useState<FillState | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const start = (entries: Entry[], field: Field, ask: string, onlyEmpty: boolean) => {
    if (!fill) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const todo = entries.filter(
      (entry) => !onlyEmpty || isBlank(cellOf(entry, field.key, field.kind)),
    );
    setState({
      field,
      proposed: new Map(),
      done: 0,
      total: todo.length,
      running: todo.length > 0,
      unknown: 0,
      problem: null,
    });
    let next = 0;
    const worker = async () => {
      while (next < todo.length && !controller.signal.aborted) {
        const entry = todo[next++];
        try {
          const value = await fill(entry, field, ask, controller.signal);
          if (controller.signal.aborted) return;
          setState((now) => {
            if (!now || abort.current !== controller) return now;
            const proposed = new Map(now.proposed);
            if (!isBlank(value)) proposed.set(entry.path, value);
            return {
              ...now,
              proposed,
              done: now.done + 1,
              unknown: now.unknown + (isBlank(value) ? 1 : 0),
            };
          });
        } catch (error) {
          if (controller.signal.aborted) return;
          controller.abort();
          setState(
            (now) =>
              now && {
                ...now,
                running: false,
                problem: error instanceof Error ? error.message : String(error),
              },
          );
          return;
        }
      }
    };
    void Promise.all(Array.from({ length: AT_ONCE }, worker)).then(() => {
      if (abort.current !== controller || controller.signal.aborted) return;
      setState((now) => now && { ...now, running: false });
    });
  };

  const stop = () => {
    abort.current?.abort();
    setState((now) => now && { ...now, running: false });
  };

  /** Drops one suggestion, accepted or rejected; the fill ends with the last. */
  const settle = (path: string) =>
    setState((now) => {
      if (!now) return now;
      const proposed = new Map(now.proposed);
      proposed.delete(path);
      return !now.running && proposed.size === 0 ? null : { ...now, proposed };
    });

  const clear = () => {
    abort.current?.abort();
    setState(null);
  };

  return { state, start, stop, settle, clear };
}

/** A proposed value as it reads in a cell. */
export const proposedText = (value: CellValue) =>
  typeof value === "boolean"
    ? value
      ? t("Yes")
      : t("No")
    : typeof value === "number"
      ? formatNumber(value)
      : cellText(value);

/** What to fill in: the property, what the assistant should look for, and which entries. */
export function FillMenu({
  fields,
  entries,
  onStart,
}: {
  fields: Field[];
  entries: Entry[];
  onStart: (field: Field, ask: string, onlyEmpty: boolean) => void;
}) {
  const fillable = fields.filter((field) => isFillable(field.kind));
  const [key, setKey] = useState(
    () =>
      fillable.find((field) =>
        entries.some((entry) => isBlank(cellOf(entry, field.key, field.kind))),
      )?.key ??
      fillable[0]?.key ??
      "",
  );
  const [ask, setAsk] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const field = fillable.find((other) => other.key === key);
  const count = field
    ? entries.filter(
        (entry) => !onlyEmpty || isBlank(cellOf(entry, field.key, field.kind)),
      ).length
    : 0;
  if (!fillable.length)
    return (
      <p className="w-64 p-1 text-muted-foreground">
        {t("Add a text, number or select property for the assistant to fill in.")}
      </p>
    );
  return (
    <form
      className="flex w-72 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (field && count) onStart(field, ask.trim(), onlyEmpty);
      }}
    >
      <Select
        value={key}
        aria-label={t("Property to fill in")}
        options={fillable.map((other) => ({
          value: other.key,
          label: fieldName(other),
        }))}
        onChange={setKey}
      />
      <textarea
        value={ask}
        rows={3}
        aria-label={t("What to fill in")}
        placeholder={t("What to fill in, such as the number of participants")}
        onChange={(event) => setAsk(event.target.value)}
        className="db-field resize-none py-1.5"
        style={{ height: "auto", minHeight: 64 }}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="prop-check"
          checked={onlyEmpty}
          onChange={(event) => setOnlyEmpty(event.target.checked)}
        />
        {t("Only empty cells")}
      </label>
      <p className="text-2xs text-muted-foreground">
        {t(
          "The assistant reads each entry's page and proposes a value. Nothing changes until you accept it.",
        )}
      </p>
      <button type="submit" className="db-new ml-0 justify-center" disabled={!count}>
        <Sparkles className="size-3.5" aria-hidden />
        {count
          ? tn(count, "Fill {count} entry", "Fill {count} entries", {
              count: formatNumber(count),
            })
          : t("Every cell is filled in")}
      </button>
    </form>
  );
}

/** Under the bar while a fill runs or has suggestions left: how far it got, and what to do with them. */
export function FillBar({
  state,
  onStop,
  onAcceptAll,
  onRejectAll,
}: {
  state: FillState;
  onStop: () => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
}) {
  const name = fieldName(state.field);
  const left = state.proposed.size;
  return (
    <div className="db-fill-bar" role="status">
      <Sparkles className="size-3.5 flex-none text-tint-foreground" aria-hidden />
      <span className="min-w-0 truncate">
        {state.problem
          ? state.problem
          : state.running
            ? t("Filling in {name}: {done} of {total}…", {
                name,
                done: formatNumber(state.done),
                total: formatNumber(state.total),
              })
            : left
              ? tn(
                  left,
                  "{count} suggestion for {name}",
                  "{count} suggestions for {name}",
                  {
                    count: formatNumber(left),
                    name,
                  },
                )
              : t("No suggestions for {name}", { name })}
        {!state.running && !state.problem && state.unknown > 0 && (
          <span className="text-muted-foreground">
            {" · "}
            {tn(state.unknown, "{count} page doesn't say", "{count} pages don't say", {
              count: formatNumber(state.unknown),
            })}
          </span>
        )}
      </span>
      <span className="flex-1" />
      {state.running && (
        <button type="button" className="db-tool" onClick={onStop}>
          {t("Stop")}
        </button>
      )}
      {left > 0 && (
        <>
          <button type="button" className="db-tool" onClick={onRejectAll}>
            {t("Reject all")}
          </button>
          <button
            type="button"
            className="db-tool db-tool-strong"
            onClick={onAcceptAll}
          >
            {t("Accept all")}
          </button>
        </>
      )}
      {!state.running && left === 0 && (
        <button type="button" className="db-tool" onClick={onRejectAll}>
          {t("Close")}
        </button>
      )}
    </div>
  );
}

/** A proposed value in its cell, with Accept and Reject. */
export function Proposed({
  value,
  onAccept,
  onReject,
}: {
  value: CellValue;
  onAccept: () => void;
  onReject: () => void;
}) {
  const text = proposedText(value);
  return (
    <span className="db-proposed">
      <span className="min-w-0 flex-1 truncate" title={text}>
        {text}
      </span>
      <button
        type="button"
        className="db-proposed-yes"
        aria-label={t("Accept {value}", { value: text })}
        title={t("Accept")}
        onClick={onAccept}
      >
        <Check className="size-3" aria-hidden />
      </button>
      <button
        type="button"
        className="db-proposed-no"
        aria-label={t("Reject {value}", { value: text })}
        title={t("Reject")}
        onClick={onReject}
      >
        <X className="size-3" aria-hidden />
      </button>
    </span>
  );
}
