import {
  addClaim,
  claimAt,
  claimsOf,
  formSections,
  isWithin,
  layoutMap,
  moveClaim,
  newMap,
  numberClaims,
  pathKey,
  readArgdown,
  removeClaim,
  shownLabel,
  sourceLabel,
  updateClaim,
  writeArgdown,
  type ArgumentMap as Map_,
  type Claim,
  type FormLine,
  type FormWords,
  type Role,
} from "@scholarkit/argdown";
import {
  GitFork,
  Info,
  Link2,
  ListOrdered,
  Maximize2,
  Minimize2,
  Network,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { msg, t, tn } from "@scholarkit/i18n";
import { cn } from "../lib/cn";
import { usePageReferences, type PageReferences } from "../references/context";
import { matchCitation } from "../references/reference";
import type { ArgumentHost } from "../lib/workspace";

/** The words standard form shows around the claims, in the interface's language. */
export const formWords = (): FormWords => ({
  mainArgument: t("Main argument"),
  argumentFor: t("Argument for {label}", { label: "{label}" }),
  objections: t("Objections and replies"),
  against: t("Against {label}", { label: "{label}" }),
  unstated: t("unstated"),
});

const ROLE_NAMES: Record<Role | "unstated", string> = {
  conclusion: msg("Conclusion"),
  reason: msg("Reason"),
  objection: msg("Objection"),
  reply: msg("Reply"),
  unstated: msg("Unstated"),
};

const WIDTH = { conclusion: 260, other: 220 };
const GAP = { x: 24, y: 56 };

/** The room around the boxes. */
const PAD = 16;

/** How wide a map is drawn, with its frame. */
export function argumentMapWidth(source: string): number {
  const { width } = layoutMap(
    readArgdown(source),
    (_claim, _path, role) => ({
      width: role === "conclusion" ? WIDTH.conclusion : WIDTH.other,
      height: 0,
    }),
    GAP,
  );
  return width + PAD * 2 + 2;
}

/** A box's height before it is measured: a header, lines of words, a source. */
const guessHeight = (claim: Claim, width: number) =>
  44 +
  Math.max(1, Math.ceil((claim.text.length * 7.2) / (width - 22))) * 18 +
  (claim.source ? 26 : 0) +
  (claim.unstated ? 20 : 0);

/** Where a source's words show: the text of a link, or a citation without its brackets. */
export const defaultSourceLabel = sourceLabel;

/** A citation source in the page's style, as "(Mill, 1859, ch. 2)"; null when the page has no such work. */
function citationLabel(source: string, references: PageReferences): string | null {
  const citation = matchCitation(source);
  if (!citation || !citation.items.every((item) => references.refs.has(item.key)))
    return null;
  return references.style.citation(citation.items, references.refs, references.numbers);
}

export interface ArgumentMapProps {
  /** The text of the `argdown` block. */
  source: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
  host?: ArgumentHost;
}

/**
 * An argument map: the conclusion on top, the reasons for it and the
 * objections to it under it, each box linked to the words it comes
 * from. Map draws the boxes, Standard form numbers the premises over a
 * line with the conclusion under it.
 */
export function ArgumentMap({
  source,
  onChange,
  readOnly = false,
  host,
}: ArgumentMapProps) {
  const map = useMemo(() => readArgdown(source), [source]);
  const [view, setView] = useState<"map" | "form">("map");
  // A new map starts with its conclusion open to type in.
  const fresh = !readOnly && !!map.root && !map.root.text && !map.root.children.length;
  const [selected, setSelected] = useState<string | null>(fresh ? "" : null);
  const [editing, setEditing] = useState<string | null>(fresh ? "" : null);
  const [sourceFor, setSourceFor] = useState<string | null>(null);
  const [picking, setPicking] = useState<{
    label: string;
    controller: AbortController;
  } | null>(null);
  const latest = useRef(map);
  useEffect(() => {
    latest.current = map;
  });
  // A pick still open when the map goes away is cancelled.
  useEffect(() => () => picking?.controller.abort(), [picking]);
  const [title, setTitle] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  // The full-size map starts with the map in hand.
  useEffect(() => {
    if (expanded) canvasRef.current?.focus({ preventScroll: true });
  }, [expanded]);

  const write = (next: Map_) => onChange(writeArgdown(next));
  const labels = useMemo(() => numberClaims(map), [map]);
  const all = useMemo(() => claimsOf(map), [map]);
  const pathOf = (key: string | null) =>
    key === null ? null : key === "" ? [] : key.split(".").map(Number);
  const selectedPath = pathOf(selected);
  const selectedClaim = selectedPath ? claimAt(map, selectedPath) : null;

  const select = (path: number[] | null) => {
    setSelected(path ? pathKey(path) : null);
    setSourceFor(null);
  };
  const add = (parent: number[], relation: "reason" | "objection") => {
    const added = addClaim(map, parent, relation);
    write(added.map);
    setSelected(pathKey(added.path));
    setEditing(pathKey(added.path));
  };
  const remove = (path: number[]) => {
    if (!path.length) return;
    write(removeClaim(map, path));
    select(path.length > 1 ? path.slice(0, -1) : []);
  };
  const pickSource = async (path: number[]) => {
    if (!host?.pickSource) {
      setSourceFor(pathKey(path));
      return;
    }
    picking?.controller.abort();
    // You pick in the text, so the full-size map steps aside.
    setExpanded(false);
    const controller = new AbortController();
    const label = shownLabel(labels.get(pathKey(path)) ?? "");
    setPicking({ label, controller });
    try {
      const picked = await host.pickSource({ label, signal: controller.signal });
      // The map may have changed while you picked: write to the one there is now.
      if (picked && !controller.signal.aborted)
        write(updateClaim(latest.current, path, { source: picked }));
    } finally {
      setPicking((current) => (current?.controller === controller ? null : current));
    }
  };

  const keys = (event: ReactKeyboardEvent) => {
    if (
      readOnly ||
      editing !== null ||
      !selectedPath ||
      event.target !== canvasRef.current
    )
      return;
    const go = (path: number[] | null) => {
      if (path && claimAt(map, path)) select(path);
      event.preventDefault();
    };
    switch (event.key) {
      case "Enter":
        setEditing(selected);
        event.preventDefault();
        return;
      case "Tab":
        add(selectedPath, event.shiftKey ? "objection" : "reason");
        event.preventDefault();
        return;
      case "Delete":
      case "Backspace":
        remove(selectedPath);
        event.preventDefault();
        return;
      case "Escape":
        go(null);
        select(null);
        return;
      case "ArrowUp":
        return go(selectedPath.length ? selectedPath.slice(0, -1) : null);
      case "ArrowDown":
        return go([...selectedPath, 0]);
      case "ArrowLeft":
      case "ArrowRight": {
        if (!selectedPath.length) return;
        const last =
          selectedPath[selectedPath.length - 1] + (event.key === "ArrowLeft" ? -1 : 1);
        return go(last < 0 ? null : [...selectedPath.slice(0, -1), last]);
      }
    }
  };

  const count = all.length;
  const linked = all.filter(({ claim }) => claim.source).length;
  const references = usePageReferences();
  const label = (source: string) =>
    host?.sourceLabel?.(source) ??
    citationLabel(source, references) ??
    sourceLabel(source);

  const body = (
    <div
      className="argument-map"
      contentEditable={false}
      role={expanded ? "dialog" : undefined}
      aria-modal={expanded || undefined}
      aria-label={expanded ? map.title || t("Argument map") : undefined}
    >
      <div className="argument-head">
        <Network className="size-4 text-tint" aria-hidden />
        <input
          className="argument-title"
          aria-label={t("Name of the argument map")}
          placeholder={t("Argument map")}
          readOnly={readOnly}
          value={title ?? map.title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (title !== null && title !== map.title) write({ ...map, title });
            setTitle(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <div className="argument-views" role="tablist" aria-label={t("Show as")}>
          <button
            type="button"
            role="tab"
            aria-selected={view === "map"}
            className={cn(view === "map" && "on")}
            onClick={() => setView("map")}
          >
            <GitFork className="size-3.5" aria-hidden />
            {t("Map")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "form"}
            className={cn(view === "form" && "on")}
            onClick={() => setView("form")}
          >
            <ListOrdered className="size-3.5" aria-hidden />
            {t("Standard form")}
          </button>
        </div>
        {host?.check && map.root && (
          <button
            type="button"
            className="argument-button"
            onClick={() => host.check?.(source)}
          >
            <Sparkles className="size-3.5" aria-hidden />
            {t("Check")}
          </button>
        )}
        <button
          type="button"
          className="argument-icon"
          aria-label={expanded ? t("Show smaller") : t("Show full size")}
          title={expanded ? t("Show smaller") : t("Show full size")}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <Minimize2 className="size-3.5" aria-hidden />
          ) : (
            <Maximize2 className="size-3.5" aria-hidden />
          )}
        </button>
      </div>
      {!map.root ? (
        <div className="argument-empty">
          {readOnly ? (
            t("No conclusion yet")
          ) : (
            <button
              type="button"
              className="argument-button"
              onClick={() => {
                write({ ...newMap(), title: map.title, rest: map.rest });
                setSelected("");
                setEditing("");
              }}
            >
              <Plus className="size-3.5" aria-hidden />
              {t("Add the conclusion")}
            </button>
          )}
        </div>
      ) : view === "map" ? (
        <>
          {picking && (
            <div className="argument-picking" role="status">
              <Link2 className="size-3.5" aria-hidden />
              <span>
                {host?.pickHint?.(picking.label) ??
                  t("Pick the source of {label}.", { label: picking.label })}
              </span>
              <button type="button" onClick={() => picking.controller.abort()}>
                {t("Cancel")}
              </button>
            </div>
          )}
          <div
            ref={canvasRef}
            className="argument-canvas"
            tabIndex={0}
            aria-label={t("Argument map")}
            onKeyDown={keys}
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) select(null);
            }}
          >
            <MapBoxes
              map={map}
              labels={labels}
              selected={selected}
              editing={editing}
              readOnly={readOnly}
              sourceLabel={label}
              onOpenSource={host?.openSource}
              onSelect={(path) => {
                select(path);
                canvasRef.current?.focus({ preventScroll: true });
              }}
              onEdit={(path) => !readOnly && setEditing(pathKey(path))}
              onText={(path, text) => {
                setEditing(null);
                if (text !== null && text !== claimAt(map, path)?.text)
                  write(updateClaim(map, path, { text }));
                canvasRef.current?.focus({ preventScroll: true });
              }}
              onMove={(path, under) => {
                const moved = moveClaim(map, path, under);
                if (!moved) return;
                write(moved.map);
                select(moved.path);
              }}
              toolbar={
                !readOnly && selectedPath && selectedClaim && editing === null ? (
                  <div
                    className="argument-tools"
                    role="toolbar"
                    aria-label={t("Claim")}
                  >
                    <button type="button" onClick={() => add(selectedPath, "reason")}>
                      <Plus className="size-3.5" aria-hidden />
                      {t("Reason")}
                    </button>
                    <button
                      type="button"
                      onClick={() => add(selectedPath, "objection")}
                    >
                      <Plus className="size-3.5" aria-hidden />
                      {selectedClaim.relation === "objection" && selectedPath.length
                        ? t("Reply")
                        : t("Objection")}
                    </button>
                    <span className="sep" />
                    <button type="button" onClick={() => void pickSource(selectedPath)}>
                      <Link2 className="size-3.5" aria-hidden />
                      {selectedClaim.source ? t("Change source") : t("Link source")}
                    </button>
                    {selectedPath.length > 0 && (
                      <button
                        type="button"
                        aria-pressed={selectedClaim.unstated}
                        className={cn(selectedClaim.unstated && "on")}
                        onClick={() =>
                          write(
                            updateClaim(map, selectedPath, {
                              unstated: !selectedClaim.unstated,
                            }),
                          )
                        }
                      >
                        {t("Unstated")}
                      </button>
                    )}
                    {selectedPath.length > 0 && (
                      <>
                        <span className="sep" />
                        <button
                          type="button"
                          aria-label={t("Delete")}
                          title={t("Delete")}
                          onClick={() => remove(selectedPath)}
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                ) : null
              }
              sourceField={
                sourceFor !== null && selectedPath && selectedClaim ? (
                  <SourceField
                    value={selectedClaim.source ?? ""}
                    onDone={(value) => {
                      setSourceFor(null);
                      if (value !== null)
                        write(
                          updateClaim(map, selectedPath, {
                            source: value.trim() || null,
                          }),
                        );
                      canvasRef.current?.focus({ preventScroll: true });
                    }}
                  />
                ) : null
              }
            />
          </div>
        </>
      ) : (
        <StandardForm map={map} sourceLabel={label} onOpenSource={host?.openSource} />
      )}
      <div className="argument-foot">
        <span className="argument-key reason">{t("Reason")}</span>
        <span className="argument-key objection">{t("Objection")}</span>
        <span className="argument-key reply">{t("Reply")}</span>
        <span className="argument-key unstated">{t("Unstated premise")}</span>
        <span className="argument-count">
          {tn(count, "{count} box", "{count} boxes")}
          {" · "}
          {tn(linked, "{count} linked to a source", "{count} linked to a source")}
        </span>
      </div>
    </div>
  );

  if (!expanded) return body;
  return (
    <>
      <div className="argument-map argument-away" contentEditable={false}>
        <Network className="size-4 text-tint" aria-hidden />
        <span>{map.title || t("Argument map")}</span>
        <button
          type="button"
          className="argument-button"
          onClick={() => setExpanded(false)}
        >
          <Minimize2 className="size-3.5" aria-hidden />
          {t("Show smaller")}
        </button>
      </div>
      {createPortal(
        <div
          className="argument-overlay"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setExpanded(false);
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              !event.defaultPrevented &&
              editing === null &&
              sourceFor === null
            ) {
              event.preventDefault();
              setExpanded(false);
            }
          }}
        >
          {body}
        </div>,
        document.body,
      )}
    </>
  );
}

function MapBoxes(props: {
  map: Map_;
  labels: Map<string, string>;
  selected: string | null;
  editing: string | null;
  readOnly: boolean;
  sourceLabel: (source: string) => string;
  onOpenSource?: (source: string) => void;
  onSelect: (path: number[]) => void;
  onEdit: (path: number[]) => void;
  onText: (path: number[], text: string | null) => void;
  onMove: (path: number[], under: number[]) => void;
  toolbar: ReactNode;
  sourceField: ReactNode;
}) {
  const { map } = props;
  const boxRefs = useRef(new Map<string, HTMLDivElement>());
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [dragging, setDragging] = useState<number[] | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const layout = useMemo(
    () =>
      layoutMap(
        map,
        (claim, path, role) => {
          const width = role === "conclusion" ? WIDTH.conclusion : WIDTH.other;
          return { width, height: heights[pathKey(path)] ?? guessHeight(claim, width) };
        },
        GAP,
      ),
    [map, heights],
  );

  // Boxes are drawn at a guessed height first, then laid out again at the height they take.
  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setHeights((current) => {
        const next: Record<string, number> = {};
        let changed = false;
        for (const [key, element] of boxRefs.current) {
          next[key] = element.offsetHeight;
          if (Math.abs((current[key] ?? -1) - next[key]) > 0.5) changed = true;
        }
        return changed || Object.keys(next).length !== Object.keys(current).length
          ? next
          : current;
      });
    });
    for (const element of boxRefs.current.values()) observer.observe(element);
    return () => observer.disconnect();
  }, [map, props.editing]);

  const byKey = new Map(layout.boxes.map((box) => [pathKey(box.path), box]));
  const selectedBox = props.selected !== null ? byKey.get(props.selected) : undefined;
  const total = layout.width + PAD * 2;
  const rootRef = useRef<HTMLDivElement>(null);
  const centered = useRef(false);

  // A map wider than the page scrolls sideways: it opens on the conclusion, and follows the selection.
  useLayoutEffect(() => {
    const canvas = rootRef.current?.parentElement;
    const root = byKey.get("");
    if (!canvas || !root || centered.current) return;
    centered.current = true;
    if (total > canvas.clientWidth)
      canvas.scrollLeft = PAD + root.x + root.width / 2 - canvas.clientWidth / 2;
  });
  // The toolbar centred on its box, and kept inside the map, also when the map is narrow.
  const floatRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const float = floatRef.current;
    const canvas = rootRef.current?.parentElement;
    if (!float || !canvas) return;
    float.style.maxWidth = `${canvas.clientWidth - 16}px`;
    const width = float.offsetWidth;
    // The boxes are centred in a wider canvas: the toolbar may use the room on either side.
    const side = Math.max(0, (canvas.clientWidth - total) / 2);
    const center = Number(float.dataset.center);
    // Inside the part of the map in view, when it scrolls sideways.
    const from = canvas.scrollLeft - side + 8;
    const to = canvas.scrollLeft - side + canvas.clientWidth - width - 8;
    float.style.left = `${Math.max(from, Math.min(center - width / 2, to))}px`;
    // Above the box: as high as the toolbar is, which wraps in a narrow map.
    if (float.dataset.above !== undefined)
      float.style.top = `${Number(float.dataset.above) - float.offsetHeight - 6}px`;
  });
  useEffect(() => {
    if (props.selected === null) return;
    boxRefs.current
      .get(props.selected)
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [props.selected]);

  return (
    <div
      ref={rootRef}
      className="argument-boxes"
      style={{ width: layout.width + PAD * 2, height: layout.height + PAD * 2 }}
    >
      <svg
        className="argument-edges"
        width={layout.width + PAD * 2}
        height={layout.height + PAD * 2}
        aria-hidden
      >
        {layout.edges.map((edge) => {
          const from = byKey.get(pathKey(edge.from));
          const to = byKey.get(pathKey(edge.to));
          if (!from || !to) return null;
          const x1 = PAD + from.x + from.width / 2;
          const y1 = PAD + from.y;
          const x2 =
            PAD +
            to.x +
            to.width / 2 +
            Math.max(
              -to.width / 3,
              Math.min(to.width / 3, (x1 - (PAD + to.x + to.width / 2)) / 3),
            );
          const y2 = PAD + to.y + to.height;
          const middle = (y1 + y2) / 2;
          const kind =
            edge.relation === "objection"
              ? "objection"
              : edge.unstated
                ? "unstated"
                : "reason";
          return (
            <g key={pathKey(edge.from)} className={`argument-edge ${kind}`}>
              <path
                d={`M${x1} ${y1} C ${x1} ${middle}, ${x2} ${middle}, ${x2} ${y2 + 8}`}
              />
              <path
                className="head"
                d={`M${x2 - 5} ${y2 + 9} L${x2} ${y2 + 1.5} L${x2 + 5} ${y2 + 9} Z`}
              />
              {kind !== "unstated" && (
                <g
                  className="badge"
                  transform={`translate(${(x1 + x2) / 2} ${middle})`}
                >
                  <circle r={8.5} />
                  <text y={4.2} textAnchor="middle">
                    {edge.relation === "objection" ? "−" : "+"}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
      {layout.boxes.map((box) => {
        const key = pathKey(box.path);
        const claim = claimAt(map, box.path);
        if (!claim) return null;
        const role = box.role;
        const isEditing = props.editing === key;
        const droppable =
          dragging !== null &&
          !isWithin(box.path, dragging) &&
          pathKey(dragging.slice(0, -1)) !== key;
        return (
          <div
            key={key}
            ref={(element) => {
              if (element) boxRefs.current.set(key, element);
              else boxRefs.current.delete(key);
            }}
            className={cn(
              "argument-box",
              role,
              claim.unstated && "unstated",
              props.selected === key && "selected",
              over === key && "drop",
            )}
            style={{ left: PAD + box.x, top: PAD + box.y, width: box.width }}
            draggable={!props.readOnly && box.path.length > 0 && !isEditing}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", claim.text);
              setDragging(box.path);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            onDragOver={(event) => {
              if (!droppable) return;
              event.preventDefault();
              setOver(key);
            }}
            onDragLeave={() => setOver((current) => (current === key ? null : current))}
            onDrop={(event) => {
              event.preventDefault();
              if (dragging && droppable) props.onMove(dragging, box.path);
              setDragging(null);
              setOver(null);
            }}
            onPointerDown={(event) => {
              if (!isEditing && !(event.target as Element).closest("a,button"))
                props.onSelect(box.path);
            }}
            onDoubleClick={() => props.onEdit(box.path)}
          >
            <div className="argument-box-head">
              <span>{t(claim.unstated ? ROLE_NAMES.unstated : ROLE_NAMES[role])}</span>
              <span className="argument-number">
                {shownLabel(props.labels.get(key) ?? "")}
              </span>
            </div>
            {isEditing ? (
              <ClaimField
                value={claim.text}
                placeholder={
                  role === "conclusion"
                    ? t("What the passage argues for")
                    : t("The claim, in your words")
                }
                onDone={(text) => props.onText(box.path, text)}
              />
            ) : (
              <div className={cn("argument-text", !claim.text && "empty")}>
                {claim.text ||
                  (role === "conclusion"
                    ? t("What the passage argues for")
                    : t("The claim, in your words"))}
              </div>
            )}
            {claim.source ? (
              <button
                type="button"
                className="argument-source"
                onClick={() => props.onOpenSource?.(claim.source!)}
                disabled={!props.onOpenSource}
              >
                <Link2 className="size-3" aria-hidden />
                {props.sourceLabel(claim.source)}
              </button>
            ) : claim.unstated ? (
              <div className="argument-note">
                <Info className="size-3" aria-hidden />
                {t("Not in the text")}
              </div>
            ) : null}
          </div>
        );
      })}
      {selectedBox && (props.toolbar || props.sourceField) && (
        <div
          className="argument-float"
          ref={floatRef}
          data-center={PAD + selectedBox.x + selectedBox.width / 2}
          data-above={selectedBox.path.length ? PAD + selectedBox.y : undefined}
          style={{
            // Above the box, or under the conclusion, which has nothing above it.
            top: selectedBox.path.length
              ? PAD + selectedBox.y - 40
              : PAD + selectedBox.y + selectedBox.height + 8,
          }}
        >
          {props.toolbar}
          {props.sourceField}
        </div>
      )}
    </div>
  );
}

function ClaimField(props: {
  value: string;
  placeholder: string;
  onDone: (text: string | null) => void;
}) {
  const [value, setValue] = useState(props.value);
  const done = useRef(false);
  const finish = (text: string | null) => {
    if (done.current) return;
    done.current = true;
    props.onDone(text);
  };
  return (
    <textarea
      className="argument-field"
      autoFocus
      rows={2}
      value={value}
      placeholder={props.placeholder}
      aria-label={props.placeholder}
      onChange={(event) => setValue(event.target.value.replace(/\n/g, " "))}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          finish(value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(null);
        }
      }}
    />
  );
}

function SourceField(props: { value: string; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState(props.value);
  const input = useRef<HTMLInputElement>(null);
  const references = usePageReferences();
  // The page's works, to cite with a click: the caret lands where the page or chapter goes.
  const works = [...references.refs.values()].slice(0, 6);
  const cite = (key: string) => {
    const next = `[@${key}, ]`;
    setValue(next);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(next.length - 1, next.length - 1);
    });
  };
  return (
    <form
      className="argument-source-field"
      onSubmit={(event) => {
        event.preventDefault();
        props.onDone(value.replace(/,\s*\]$/, "]"));
      }}
    >
      <div className="argument-source-row">
        <input
          ref={input}
          autoFocus
          value={value}
          aria-label={t("Source")}
          placeholder={t("A link or a citation, such as [@key, p. 4]")}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") props.onDone(null);
          }}
        />
        <button type="submit">{t("Done")}</button>
      </div>
      {works.length > 0 && (
        <div className="argument-source-works" aria-label={t("Cite")}>
          {works.map((work) => (
            <button key={work.key} type="button" onClick={() => cite(work.key)}>
              {references.style.citation(
                [{ key: work.key, locator: "" }],
                references.refs,
                references.numbers,
              )}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

function StandardForm(props: {
  map: Map_;
  sourceLabel: (source: string) => string;
  onOpenSource?: (source: string) => void;
}) {
  const words = formWords();
  const sections = formSections(props.map, words);
  const line = (l: FormLine, key: string, kind = "") => (
    <div key={key} className={cn("argument-line", kind)}>
      <span className="argument-line-label">{l.label}</span>
      <span className="argument-line-text">
        {l.against ? `${words.against.replace("{label}", l.against)}: ` : ""}
        {l.text || "…"}
        {l.unstated && <span className="argument-unstated">{t("Unstated")}</span>}
      </span>
      {l.source && (
        <button
          type="button"
          className="argument-source"
          onClick={() => props.onOpenSource?.(l.source!)}
          disabled={!props.onOpenSource}
        >
          {props.sourceLabel(l.source)}
        </button>
      )}
    </div>
  );
  return (
    <div className="argument-form">
      {sections.map((section, i) => (
        <section key={i}>
          <h4>{section.heading}</h4>
          {section.premises.map((l, j) =>
            line(
              l,
              `p${j}`,
              l.against ? (l.label.startsWith("R") ? "reply" : "objection") : "",
            ),
          )}
          {section.conclusion && (
            <>
              <div className="argument-rule" />
              {line(section.conclusion, "c")}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

/** Role names for screen readers and lists elsewhere, such as the assistant's cards. */
/** A map as its standard form only, with its title: for paper, where boxes and arrows don't flow. */
export function ArgumentForm(props: {
  source: string;
  sourceLabel?: (source: string) => string;
  /** Leaves the title out, where something around the form shows it. */
  untitled?: boolean;
}) {
  const map = useMemo(() => readArgdown(props.source), [props.source]);
  return (
    <div className="argument-map print">
      {map.title && !props.untitled && (
        <div className="argument-print-title">{map.title}</div>
      )}
      <StandardForm map={map} sourceLabel={props.sourceLabel ?? defaultSourceLabel} />
    </div>
  );
}

export const roleName = (claim: Claim, role: Role) =>
  t(claim.unstated ? ROLE_NAMES.unstated : ROLE_NAMES[role]);
