import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/**
 * One item of a menu: an action, a submenu (`items`) or a divider. An item that opens a
 * dialog ends its label in an ellipsis; a destructive one goes last and shows in red.
 */
export type MenuItem =
  | {
      label: string;
      onSelect?: () => void;
      /** A submenu, one level deep. */
      items?: MenuItem[];
      destructive?: boolean;
      disabled?: boolean;
      /** A check before the label, for the current choice in a submenu. */
      checked?: boolean;
      /** A key hint at the end of the row, such as "Ctrl+C". */
      shortcut?: string;
      /** What the item gives, drawn: for a choice that is easier to see than to read. */
      icon?: ReactNode;
      /** In bold: what the menu was opened for, such as a correction. */
      strong?: boolean;
    }
  /** A line or two to read above the actions, such as what is wrong with the words. */
  | { note: string }
  | "separator";

/** The name the editor's callers use. */
export type MenuEntry = MenuItem;

/** A menu and where it opens, in window coordinates. */
export interface MenuAt {
  x: number;
  y: number;
  /** `x` is the menu's right edge, for a button at the end of a row. */
  end?: boolean;
  entries: MenuItem[];
}

type Action = Extract<MenuItem, { label: string }>;

const isAction = (entry: MenuItem | undefined): entry is Action =>
  typeof entry === "object" && "label" in entry;

const EDGE = 4;

/** A menu at the pointer, as a right-click opens it, with its submenus. */
export function ContextMenu({ menu, onClose }: { menu: MenuAt; onClose: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const outside = (event: Event) => {
      if (!layer.current?.contains(event.target as Node)) close.current();
    };
    const away = () => close.current();
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("blur", away);
    window.addEventListener("resize", away);
    window.addEventListener("scroll", away, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("blur", away);
      window.removeEventListener("resize", away);
      window.removeEventListener("scroll", away, true);
    };
  }, []);

  // A modal dialog lies over the whole page: a menu opened in one has to be inside it.
  const [place] = useState(
    () => [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body,
  );

  return createPortal(
    <div
      ref={layer}
      className="sk-menu-layer"
      onContextMenu={(event) => event.preventDefault()}
    >
      <MenuList
        entries={menu.entries}
        at={{ x: menu.x, y: menu.y, end: menu.end }}
        onClose={onClose}
      />
    </div>,
    place,
  );
}

/** Where a list opens: at a point, or beside the item that opens it. */
type Place = { x: number; y: number; end?: boolean } | { beside: DOMRect };

function MenuList({
  entries,
  at,
  onClose,
  onBack,
  autoFocus = true,
  onEnter,
}: {
  /** The pointer came into this list: a submenu stays open. */
  onEnter?: () => void;
  entries: MenuItem[];
  at: Place;
  autoFocus?: boolean;
  onClose: () => void;
  /** Closes this submenu and goes back to its parent. */
  onBack?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const [open, setOpen] = useState<{
    index: number;
    focus: boolean;
    beside: DOMRect;
  } | null>(null);
  const hoverTimer = useRef<number | undefined>(undefined);

  // Kept inside the window; a submenu that doesn't fit on the right opens on the left.
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const maxLeft = window.innerWidth - box.width - EDGE;
    const maxTop = window.innerHeight - box.height - EDGE;
    let left: number;
    let top: number;
    if ("beside" in at) {
      left = at.beside.right + 2;
      if (left > maxLeft) left = at.beside.left - box.width - 2;
      top = at.beside.top - 5;
    } else {
      left = at.end ? at.x - box.width : at.x;
      top = at.y;
    }
    setPlace({
      left: Math.max(EDGE, Math.min(left, maxLeft)),
      top: Math.max(EDGE, Math.min(top, maxTop)),
    });
  }, [at]);

  function items() {
    return [
      ...(ref.current?.querySelectorAll<HTMLElement>(
        ":scope > [role^=menuitem]:not([aria-disabled=true])",
      ) ?? []),
    ];
  }
  const rowAt = (index: number) =>
    ref.current?.querySelector<HTMLElement>(`:scope > [data-index="${index}"]`) ?? null;

  // The first item takes focus, so the keyboard works at once.
  useEffect(() => {
    if (place && autoFocus) items()[0]?.focus({ preventScroll: true });
    // Only when the list is placed, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place !== null]);

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const openSub = (index: number, focus: boolean) => {
    window.clearTimeout(hoverTimer.current);
    const row = rowAt(index);
    if (row) setOpen({ index, focus, beside: row.getBoundingClientRect() });
  };

  const pick = (entry: Action, index: number) => {
    if (entry.disabled) return;
    if (entry.items) {
      openSub(index, true);
      return;
    }
    onClose();
    entry.onSelect?.();
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    // Keys belong to the list that has focus.
    if ((event.target as HTMLElement).closest(".sk-menu") !== ref.current) return;
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const focus = (index: number) => list[(index + list.length) % list.length]?.focus();
    switch (event.key) {
      case "ArrowDown":
        focus(at + 1);
        break;
      case "ArrowUp":
        focus(at < 0 ? -1 : at - 1);
        break;
      case "Home":
        focus(0);
        break;
      case "End":
        focus(-1);
        break;
      case "ArrowRight": {
        const index = Number(list[at]?.dataset.index);
        const entry = entries[index];
        if (isAction(entry) && entry.items) openSub(index, true);
        else return;
        break;
      }
      case "ArrowLeft":
        if (!onBack) return;
        onBack();
        break;
      case "Escape":
        if (onBack) onBack();
        else onClose();
        break;
      case "Tab":
        onClose();
        break;
      default: {
        // A letter goes to the next item that starts with it.
        if (event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey)
          return;
        const key = event.key.toLocaleLowerCase();
        const next = [...list.slice(at + 1), ...list.slice(0, at + 1)].find((item) =>
          item.textContent?.trim().toLocaleLowerCase().startsWith(key),
        );
        next?.focus();
      }
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const sub = open !== null ? entries[open.index] : undefined;

  return (
    <>
      <div
        ref={ref}
        role="menu"
        className="sk-menu"
        style={place ?? { left: 0, top: 0, visibility: "hidden" }}
        onKeyDown={onKeyDown}
        onPointerEnter={onEnter}
      >
        {entries.map((entry, index) => {
          if (entry === "separator") {
            return <div key={index} role="separator" className="sk-menu-separator" />;
          }
          if ("note" in entry) {
            return (
              <div key={index} className="sk-menu-note">
                {entry.note}
              </div>
            );
          }
          const checkable = entries.some((e) => isAction(e) && e.checked !== undefined);
          return (
            <button
              key={index}
              type="button"
              role={entry.checked !== undefined ? "menuitemcheckbox" : "menuitem"}
              aria-checked={entry.checked}
              aria-disabled={entry.disabled || undefined}
              aria-haspopup={entry.items ? "menu" : undefined}
              aria-expanded={entry.items ? open?.index === index : undefined}
              data-index={index}
              data-destructive={entry.destructive || undefined}
              data-strong={entry.strong || undefined}
              data-open={entry.items && open?.index === index ? "" : undefined}
              className="sk-menu-item"
              tabIndex={-1}
              onClick={() => pick(entry, index)}
              onPointerEnter={(event) => {
                if (event.pointerType !== "mouse") return;
                if (!entry.disabled) (event.currentTarget as HTMLElement).focus();
                window.clearTimeout(hoverTimer.current);
                if (entry.items && !entry.disabled) {
                  hoverTimer.current = window.setTimeout(
                    () => openSub(index, false),
                    120,
                  );
                } else if (open) {
                  hoverTimer.current = window.setTimeout(() => setOpen(null), 200);
                }
              }}
            >
              {checkable && (
                <span className="sk-menu-check" aria-hidden>
                  {entry.checked ? <CheckIcon /> : null}
                </span>
              )}
              {entry.icon ? (
                <span className="sk-menu-icon" aria-hidden>
                  {entry.icon}
                </span>
              ) : null}
              <span className="sk-menu-label">{entry.label}</span>
              {entry.shortcut && !entry.items ? (
                <span className="sk-menu-shortcut" aria-hidden>
                  {entry.shortcut}
                </span>
              ) : null}
              {entry.items ? (
                <span className="sk-menu-chevron" aria-hidden>
                  <ChevronIcon />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {open !== null && isAction(sub) && sub.items && (
        <SubMenu
          key={open.index}
          entries={sub.items}
          beside={open.beside}
          focus={open.focus}
          onEnter={() => window.clearTimeout(hoverTimer.current)}
          onClose={onClose}
          onBack={() => {
            const row = rowAt(open.index);
            setOpen(null);
            row?.focus();
          }}
        />
      )}
    </>
  );
}

function SubMenu(props: {
  entries: MenuItem[];
  beside: DOMRect;
  focus: boolean;
  onEnter: () => void;
  onClose: () => void;
  onBack: () => void;
}) {
  // The place is fixed when the submenu opens.
  const [at] = useState<Place>(() => ({ beside: props.beside }));
  return (
    <MenuList
      entries={props.entries}
      at={at}
      autoFocus={props.focus}
      onEnter={props.onEnter}
      onClose={props.onClose}
      onBack={props.onBack}
    />
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}
