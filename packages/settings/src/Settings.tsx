import { t } from "@scholarkit/i18n";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BackIcon, CloseIcon, InfoIcon, NextIcon, SearchIcon } from "./icons";
import {
  searchSections,
  visibleSections,
  type CardDef,
  type RowDef,
  type SectionDef,
} from "./sections";

/**
 * The explanation of a setting, behind an info button after its label: it shows on hover and
 * on focus, and a click or a tap keeps it open until the next click or Escape.
 */
function RowInfo({ label, children }: { label: ReactNode; children: ReactNode }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [above, setAbove] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const leave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  const shown = hovered || pinned;

  // Above the label when the section's scroll area has no room left under it.
  const place = () => {
    const at = button.current?.getBoundingClientRect();
    if (!at) return;
    const area = button.current?.closest(".sk-settings-main")?.getBoundingClientRect();
    const bottom = area?.bottom ?? window.innerHeight;
    const top = area?.top ?? 0;
    setAbove(bottom - at.bottom < 132 && at.top - top > bottom - at.bottom);
  };
  const show = () => {
    clearTimeout(leave.current);
    place();
    setHovered(true);
  };
  // A moment to move from the button onto the text, which may hold a link.
  const hide = () => {
    clearTimeout(leave.current);
    leave.current = setTimeout(() => setHovered(false), 120);
  };
  useEffect(() => () => clearTimeout(leave.current), []);

  // Escape closes the explanation, not the dialog around it: caught on the window, ahead of a
  // dialog that listens on the document.
  useEffect(() => {
    if (!shown) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setPinned(false);
      setHovered(false);
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [shown]);

  useEffect(() => {
    if (!pinned) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (button.current?.contains(target) || tip.current?.contains(target)) return;
      setPinned(false);
      setHovered(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [pinned]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="sk-settings-info"
        aria-label={
          typeof label === "string"
            ? t("About “{setting}”", { setting: label })
            : t("About this setting")
        }
        aria-expanded={shown}
        aria-describedby={shown ? id : undefined}
        onPointerEnter={(event) => event.pointerType === "mouse" && show()}
        onPointerLeave={hide}
        onFocus={show}
        onBlur={() => setHovered(false)}
        onClick={() => {
          place();
          setPinned(!pinned);
        }}
      >
        <InfoIcon />
      </button>
      {shown && (
        <div
          ref={tip}
          id={id}
          role="tooltip"
          className="sk-settings-info-text"
          data-side={above ? "above" : "below"}
          onPointerEnter={() => clearTimeout(leave.current)}
          onPointerLeave={hide}
        >
          {children}
        </div>
      )}
    </>
  );
}

/**
 * One setting: the label on the left, the control on the right. Its explanation
 * (`description`) waits behind an info button; a `note` stays in view under the label, for what
 * the reader has to see: a state, a warning, where their text goes. `children` go under it.
 */
export function SettingsRow({
  label,
  description,
  note,
  badge,
  control,
  children,
}: {
  label: ReactNode;
  description?: ReactNode;
  note?: ReactNode;
  badge?: string;
  /** null or left out for a row whose content goes below it. */
  control?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="sk-settings-row">
      <div className="sk-settings-row-line">
        <div className="sk-settings-row-text">
          <div className="sk-settings-row-head">
            <p className="sk-settings-row-label">
              {label}
              {badge && <span className="sk-settings-badge">{badge}</span>}
            </p>
            {description && <RowInfo label={label}>{description}</RowInfo>}
          </div>
          {note && <div className="sk-settings-row-note">{note}</div>}
        </div>
        {control !== null && control !== undefined && (
          <div className="sk-settings-row-control">{control}</div>
        )}
      </div>
      {children}
    </div>
  );
}

/**
 * A card of rows with its title above them. What the card as a whole is for (`description`)
 * waits behind an info button after the title.
 */
export function SettingsCard({
  title,
  description,
  children,
  label,
}: {
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** For screen readers, when the card has no title. */
  label?: string;
}) {
  return (
    <section className="sk-settings-card" aria-label={label}>
      {title && (
        <div className="sk-settings-card-head">
          <h4 className="sk-settings-card-title">{title}</h4>
          {description && <RowInfo label={title}>{description}</RowInfo>}
        </div>
      )}
      {children}
    </section>
  );
}

function Row({ row }: { row: RowDef }) {
  return (
    <SettingsRow
      label={row.label}
      description={row.description}
      note={row.note}
      badge={row.badge}
      control={row.control}
    >
      {row.after}
    </SettingsRow>
  );
}

function Card({ card }: { card: CardDef }) {
  if (card.content !== undefined && card.bare) return <>{card.content}</>;
  return (
    <SettingsCard title={card.title} description={card.description}>
      {card.content !== undefined
        ? card.content
        : card.rows.map((row) => <Row key={row.id} row={row} />)}
    </SettingsCard>
  );
}

export interface SettingsProps {
  /** Every section the app has, shared and its own; the dialog puts them in order. */
  sections: SectionDef[];
  /** The section on show. One that isn't there shows the first. */
  section: string;
  onSectionChange: (id: string) => void;
  /** The app, named above its own sections. */
  app: { name: string; icon?: ReactNode };
  /** The heading, such as the app dialog's own title element. Default: "Settings". */
  title?: ReactNode;
  /** At the foot of the section list: the app and its version. */
  footer?: ReactNode;
  /** Draws the close button. */
  onClose?: () => void;
  /** On a narrow screen, open on the section rather than on the list of sections. */
  startOnSection?: boolean;
}

/**
 * The settings dialog's body: the section list with search on the left, the section's cards on
 * the right. Under about 640px wide the list is the first screen and a section opens over it,
 * with a back arrow. The app's own dialog holds it: it gives the size, the backdrop, Escape and
 * the focus trap.
 */
export function Settings({
  sections,
  section,
  onSectionChange,
  app,
  title,
  footer,
  onClose,
  startOnSection = false,
}: SettingsProps) {
  const [query, setQuery] = useState("");
  // On a narrow screen: the list, or the section opened from it.
  const [opened, setOpened] = useState(startOnSection);
  // A section picked from inside the dialog (a link in a row) opens it on a narrow screen too.
  const [shownSection, setShownSection] = useState(section);
  if (shownSection !== section) {
    setShownSection(section);
    setOpened(true);
  }

  const { shared, own } = visibleSections(sections);
  const all = [...shared, ...own];
  const active = all.find((s) => s.id === section) ?? all[0];
  const searching = query.trim().length > 0;
  const hits = searching ? searchSections(all, query) : [];

  const pick = (id: string) => {
    setQuery("");
    setOpened(true);
    onSectionChange(id);
  };

  const item = (s: SectionDef) => (
    <button
      key={s.id}
      type="button"
      className="sk-settings-item"
      aria-current={s.id === active?.id && !searching ? "page" : undefined}
      onClick={() => pick(s.id)}
    >
      {s.icon}
      <span>{s.label}</span>
      <span className="sk-settings-item-next">
        <NextIcon />
      </span>
    </button>
  );

  return (
    <div
      className="sk-settings"
      data-view={searching ? "search" : opened ? "section" : "list"}
    >
      <div className="sk-settings-body">
        <nav className="sk-settings-nav" aria-label={t("Settings sections")}>
          <div className="sk-settings-title">{title ?? <h2>{t("Settings")}</h2>}</div>
          <label className="sk-settings-search">
            <SearchIcon />
            <input
              type="search"
              value={query}
              placeholder={t("Search settings")}
              aria-label={t("Search settings")}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="sk-settings-list">
            {shared.map(item)}
            {own.length > 0 && (
              <>
                <p className="sk-settings-group">
                  {app.icon}
                  {app.name}
                </p>
                {own.map(item)}
              </>
            )}
          </div>
          {footer && <p className="sk-settings-footer">{footer}</p>}
        </nav>
        <div
          key={searching ? "search" : active?.id}
          className="sk-settings-main"
          role="region"
          aria-label={searching ? t("Search results") : active?.label}
        >
          {searching ? (
            <>
              <div className="sk-settings-heading">
                <h3>{t("Search results")}</h3>
              </div>
              {hits.length === 0 ? (
                <p className="sk-settings-empty">
                  {t("No settings match “{query}”.", { query: query.trim() })}
                </p>
              ) : (
                hits.map((hit) => (
                  <SettingsCard key={hit.section.id} title={hit.section.label}>
                    {hit.rows.map((row) => (
                      <Row key={row.id} row={row} />
                    ))}
                  </SettingsCard>
                ))
              )}
            </>
          ) : active ? (
            <>
              <div className="sk-settings-heading">
                <button
                  type="button"
                  className="sk-settings-icon-button sk-settings-back"
                  aria-label={t("All settings")}
                  title={t("All settings")}
                  onClick={() => setOpened(false)}
                >
                  <BackIcon />
                </button>
                <h3>{active.label}</h3>
              </div>
              {active.cards.map((card) => (
                <Card key={card.title} card={card} />
              ))}
            </>
          ) : null}
        </div>
      </div>
      {onClose && (
        <button
          type="button"
          className="sk-settings-icon-button sk-settings-close"
          aria-label={t("Close")}
          title={t("Close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      )}
    </div>
  );
}
