import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Check, ChevronDown, MoreHorizontal } from "lucide-react";
import { t } from "@scholarkit/i18n";
import { cn } from "@scholarkit/editor/lib/cn";
import {
  editEntries,
  openContextMenu,
  showMenu,
  type MenuItem,
} from "@scholarkit/menu";
import type { MarkedMoment } from "@/lib/phone";
import { clock, type Turn } from "@/lib/transcript";
import {
  selectionIn,
  selectionPlace,
  turnKey,
  useTurnText,
  type Typed,
} from "@/lib/turn-text";
import { speakerName } from "@/lib/turns";
import { TurnMarks } from "./TurnMarks";

/** Who says a turn, being chosen in place of its name: from the speakers, or by a new name. */
export type Choosing = "names" | "new" | null;

export interface TurnActions {
  onSpeaker: (name: string) => void;
  /** Gives the words between two places in the turn to a speaker, as a turn of their own. */
  onPart: (from: number, to: number, name: string) => void;
  onSplit: (at: number) => void;
  /** Joins the turn to the one above it, or takes the one below into it. */
  onJoin: (which: "above" | "below") => void;
  onStart: (time: number) => void;
}

/** One turn: its time, its speaker, and its words to correct, split and join. */
export function TurnRow({
  turn,
  names,
  marks,
  playing,
  choosing,
  above,
  below,
  startAt,
  typed,
  actions,
  onChoose,
  onPlay,
  onText,
}: {
  turn: Turn;
  /** Everyone who speaks in the transcript. */
  names: string[];
  /** The moments marked while recording that fall in this turn. */
  marks: MarkedMoment[];
  /** The recording is at this turn now. */
  playing: boolean;
  choosing: Choosing;
  /** Whether there is a turn above and below to join it with. */
  above: boolean;
  below: boolean;
  /** Where the recording is now, and whether the turn can start there; null without one. */
  startAt: { time: number; possible: boolean } | null;
  typed: Typed;
  actions: TurnActions;
  onChoose: (choosing: Choosing) => void;
  /** Plays the recording from this turn's time, or from the seconds given. */
  onPlay?: (from?: number) => void;
  onText: (text: string) => void;
}) {
  const { field, shown, onChange, onBlur } = useTurnText({
    text: turn.text,
    typedRef: typed,
    onText,
  });
  const nameButton = useRef<HTMLButtonElement>(null);
  const [bar, setBar] = useState<{
    from: number;
    to: number;
    left: number;
    top: number;
  } | null>(null);
  /** The words are a turn, with a time: not a note between turns. */
  const isTurn = turn.time !== null;
  const others = names.filter((name) => name !== turn.speaker);

  const showBar = () => {
    const element = field.current;
    if (!element || !isTurn) return;
    const { from, to } = selectionIn(element);
    if (from === to) return setBar(null);
    const place = selectionPlace(element);
    const line = parseFloat(getComputedStyle(element).lineHeight) || 24;
    setBar({
      from,
      to,
      left: element.offsetLeft + place.left - 8,
      // Over the first line it would cover the name: above the whole turn then.
      top: place.top < line / 2 ? 4 : element.offsetTop + place.top - 2,
    });
  };

  const entries = (): MenuItem[] => {
    const element = field.current;
    const inText = element !== null && document.activeElement === element;
    const { from, to } = inText ? selectionIn(element) : { from: 0, to: 0 };
    const words = from !== to;
    return [
      ...(words
        ? [
            {
              label: t("Give the selected words to"),
              disabled: others.length === 0,
              items: others.map((name) => ({
                label: name,
                onSelect: () => actions.onPart(from, to, name),
              })),
            },
          ]
        : []),
      {
        label: words ? t("Give the whole turn to") : t("Give to"),
        items: [
          ...names.map((name) => ({
            label: name,
            checked: name === turn.speaker,
            onSelect: () => actions.onSpeaker(name),
          })),
          { label: t("New speaker…"), checked: false, onSelect: () => onChoose("new") },
        ],
      },
      "separator",
      {
        label: t("Split at the cursor"),
        shortcut: t("Enter"),
        disabled: words || from === 0 || from >= turn.text.length,
        onSelect: () => actions.onSplit(from),
      },
      {
        label: t("Join with the turn above"),
        shortcut: t("Backspace"),
        disabled: !above,
        onSelect: () => actions.onJoin("above"),
      },
      {
        label: t("Join with the turn below"),
        disabled: !below,
        onSelect: () => actions.onJoin("below"),
      },
      ...(startAt
        ? [
            "separator" as const,
            {
              label: t("Start at {time}", { time: clock(startAt.time) }),
              disabled: !startAt.possible,
              onSelect: () => actions.onStart(startAt.time),
            },
          ]
        : []),
    ];
  };

  const contextMenu = (event: MouseEvent) => {
    if (!isTurn) return;
    const text = editEntries(event.target);
    setBar(null);
    openContextMenu(
      event,
      [...entries(), ...(text.length ? ["separator" as const, ...text] : [])],
      { text: event.target === field.current },
    );
  };

  return (
    <li
      className={cn(
        "group relative grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 rounded-lg px-3 py-2.5 focus-within:bg-muted/70 hover:bg-muted/40",
        playing && "bg-tint-soft/60",
      )}
      onContextMenu={contextMenu}
    >
      {onPlay && turn.time !== null ? (
        <button
          type="button"
          className="-mx-1 self-start rounded px-1 pt-0.5 text-left text-xs text-tint-foreground tabular-nums hover:bg-tint-soft"
          title={t("Listen from {time}", { time: clock(turn.time) })}
          onClick={() => onPlay()}
        >
          {clock(turn.time)}
        </button>
      ) : (
        <span className="pt-0.5 text-xs text-tint-foreground tabular-nums">
          {turn.time === null ? "" : clock(turn.time)}
        </span>
      )}
      <div className="min-w-0">
        {choosing ? (
          <SpeakerChoice
            names={names}
            current={turn.speaker}
            choosing={choosing}
            onChoose={onChoose}
            onSpeaker={actions.onSpeaker}
            onEscape={() => {
              onChoose(null);
              // Once the name is back in its place.
              setTimeout(() => nameButton.current?.focus(), 0);
            }}
          />
        ) : (
          isTurn && (
            <button
              ref={nameButton}
              type="button"
              className="turn-speaker -mx-1.5 -my-0.5 flex h-5 w-fit max-w-[calc(100%-1.5rem)] items-center gap-0.5 rounded px-1.5 text-xs font-semibold text-muted-foreground group-focus-within:text-foreground hover:bg-tint-soft hover:text-tint-foreground"
              title={t("Give this turn to another speaker")}
              onClick={() => onChoose("names")}
            >
              <span className="truncate">{turn.speaker || t("Speaker?")}</span>
              <ChevronDown
                className="size-3 shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
                aria-hidden
              />
            </button>
          )
        )}
        {marks.length > 0 && (
          <div className="mt-1 mb-0.5 flex flex-wrap gap-1.5">
            <TurnMarks marks={marks} className="turn-mark" onPlay={onPlay} />
          </div>
        )}
        <textarea
          ref={field}
          rows={1}
          className="turn-text mt-0.5 text-[15px]"
          aria-label={
            turn.time === null
              ? t("Text")
              : t("What {speaker} says at {time}", {
                  speaker: turn.speaker || t("someone"),
                  time: clock(turn.time),
                })
          }
          value={shown}
          onChange={(event) => {
            setBar(null);
            onChange(event.target.value);
          }}
          onSelect={showBar}
          onKeyDown={(event) => {
            if (event.key === "Escape" && bar) {
              event.preventDefault();
              setBar(null);
            }
            if (!isTurn) return;
            turnKey(event, {
              onSplit: (at) => {
                setBar(null);
                actions.onSplit(at);
              },
              onJoin: () => actions.onJoin("above"),
            });
          }}
          onBlur={(event) => {
            // Into the bar: the words stay chosen.
            if (!event.relatedTarget?.closest("[data-give-bar]")) setBar(null);
            onBlur();
          }}
        />
        {bar && (
          <GiveBar
            names={others}
            left={bar.left}
            top={bar.top}
            onGive={(name) => {
              setBar(null);
              actions.onPart(bar.from, bar.to, name);
            }}
            onClose={() => setBar(null)}
          />
        )}
      </div>
      {isTurn && (
        <button
          type="button"
          aria-haspopup="menu"
          aria-label={t("Change this turn")}
          title={t("Change this turn")}
          className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 outline-none group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:opacity-100"
          // The cursor stays in the words, for Split at the cursor.
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const menu = entries();
            setBar(null);
            showMenu({ x: box.right, y: box.bottom + 4, end: true, entries: menu });
          }}
        >
          <MoreHorizontal className="size-4" aria-hidden />
        </button>
      )}
    </li>
  );
}

const CHOICE =
  "inline-flex h-6 max-w-48 items-center gap-1 rounded-md border bg-background px-2 font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-tint-edge aria-pressed:bg-tint-soft aria-pressed:text-tint-foreground";

/** The speakers in place of a turn's name, to say whose it is. */
function SpeakerChoice({
  names,
  current,
  choosing,
  onChoose,
  onSpeaker,
  onEscape,
}: {
  names: string[];
  current: string;
  choosing: Choosing;
  onChoose: (choosing: Choosing) => void;
  onSpeaker: (name: string) => void;
  onEscape: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Opened from the name, the keyboard goes on in the choices; after a split it stays in the words.
  useEffect(() => {
    if (document.activeElement?.tagName === "TEXTAREA") return;
    const buttons = box.current?.querySelectorAll("button");
    const pressed = box.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!box.current?.contains(document.activeElement))
      (pressed ?? buttons?.[0])?.focus({ preventScroll: true });
  }, []);
  return (
    <div
      ref={box}
      data-speaker-choice
      role="group"
      aria-label={t("Who says this?")}
      className="mb-1 flex flex-wrap items-center gap-1.5 pr-6 text-xs"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onEscape();
      }}
    >
      {names.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={name === current}
          className={CHOICE}
          onClick={() => onSpeaker(name)}
        >
          {name === current && <Check className="size-3 shrink-0" aria-hidden />}
          <span className="truncate">{name}</span>
        </button>
      ))}
      {choosing === "new" ? (
        <NameField
          className="h-6 w-32 text-xs"
          onName={onSpeaker}
          onCancel={() => onChoose(null)}
        />
      ) : (
        <button
          type="button"
          className="inline-flex h-6 items-center rounded-md px-2 font-medium text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onChoose("new")}
        >
          {t("New speaker…")}
        </button>
      )}
    </div>
  );
}

/** The name of a new speaker: Enter or leaving the field takes it, empty changes nothing. */
function NameField({
  className,
  onName,
  onCancel,
}: {
  className?: string;
  onName: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    const given = speakerName(name);
    if (given) onName(given);
    else onCancel();
  };
  return (
    <input
      autoFocus
      aria-label={t("Name of the new speaker")}
      placeholder={t("Name")}
      className={cn(
        "rounded-md border border-ring bg-background px-2 outline-none",
        className,
      )}
      value={name}
      maxLength={80}
      onChange={(event) => setName(event.target.value)}
      onBlur={finish}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          finish();
        }
        if (event.key === "Escape") done.current = true;
      }}
    />
  );
}

/** Over selected words: gives them to another speaker, as a turn of their own. */
function GiveBar({
  names,
  left,
  top,
  onGive,
  onClose,
}: {
  names: string[];
  /** Where the words start, in the turn. The bar is above it. */
  left: number;
  top: number;
  onGive: (name: string) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [naming, setNaming] = useState(false);
  const [at, setAt] = useState(left);

  // Inside the turn's width, however far to the right the words start.
  useLayoutEffect(() => {
    const element = box.current;
    const row = element?.offsetParent;
    if (!element || !row) return;
    setAt(Math.max(8, Math.min(left, row.clientWidth - element.offsetWidth - 8)));
  }, [left, naming]);

  return (
    <div
      ref={box}
      data-give-bar
      role="toolbar"
      aria-label={t("Give the selected words to")}
      className="absolute z-[5] flex min-h-9 w-max max-w-[calc(100%-1rem)] -translate-y-full flex-wrap items-center gap-1 rounded-lg bg-popover p-1.5 text-[13px] shadow-(--pop-shadow)"
      style={{ left: at, top }}
      onMouseDown={(event) => {
        // The words stay selected; a field to type in takes the cursor.
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      onBlur={(event) => {
        if (naming || event.currentTarget.contains(event.relatedTarget)) return;
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      <span className="px-1.5 text-muted-foreground">{t("Give to")}</span>
      {names.map((name) => (
        <button
          key={name}
          type="button"
          className="h-6 max-w-40 truncate rounded-md px-2 font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onGive(name)}
        >
          {name}
        </button>
      ))}
      {naming ? (
        <NameField
          className="h-6 w-32 text-[13px]"
          onName={onGive}
          onCancel={onClose}
        />
      ) : (
        <button
          type="button"
          className="h-6 rounded-md px-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setNaming(true)}
        >
          {t("New…")}
        </button>
      )}
    </div>
  );
}
