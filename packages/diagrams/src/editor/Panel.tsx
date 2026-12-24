import { t } from "@scholarkit/i18n";
import { showMenu } from "@scholarkit/menu";
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  Ban,
  Bold,
  ChevronDown,
  Columns3,
  Crop,
  Group,
  Image,
  Italic,
  PanelLeft,
  PanelTop,
  Plus,
  RotateCcw,
  RotateCw,
  Rows3,
  Subscript,
  Superscript,
  Ungroup,
  X,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  CLASS_KINDS,
  classKind,
  evened,
  flipped,
  growsBy,
  keyOf,
  KEYS,
  withClassKind,
  withHeadings,
  withPart,
  withTitle,
  type Cell,
  type ClassKind,
  type Key,
} from "../grid";
import {
  ALIGNS,
  COLORS,
  FONTS,
  hasGrid,
  HEADS,
  isArrow,
  isMute,
  isPicture,
  isShape,
  LABEL_VIEWS,
  LINE_STYLES,
  MASKS,
  MOST_DESCRIPTION,
  LINE_WIDTHS,
  ROUTES,
  RULES,
  type Align,
  textOf,
  type Arrow,
  type Color,
  type Gridded,
  type Item,
  type OwnColor,
  type PictureShape,
  type Shape,
} from "../model";
import { paintOf } from "../paint";
import { isGroup, mayTurn } from "./arrange";
import { hasLook, type Commands, type TextLook } from "./commands";
import {
  DashIcon,
  HeadIcon,
  MaskIcon,
  OrderIcon,
  RouteIcon,
  RulesIcon,
  WidthIcon,
} from "./icons";
import { visibleLabels } from "../labels";
import { hidesPart } from "./crop";
import {
  colorName,
  fontLabel,
  headName,
  maskName,
  MOD,
  routeName,
  rulesName,
  SHIFT_MOD,
  styleLabel,
  viewName,
} from "./names";
import type { EditorState } from "./store";
import { typeStyle } from "./TextBox";
import { IconButton } from "./Tools";
import { wordsOf } from "./labels";
import { onOneLine, retyped } from "./type";

/** What all items have in common, or undefined when they differ. */
function common<T, V>(items: readonly T[], value: (item: T) => V): V | undefined {
  if (!items.length) return undefined;
  const first = value(items[0]!);
  const same = JSON.stringify(first);
  return items.every((item) => JSON.stringify(value(item)) === same)
    ? first
    : undefined;
}

/** The options of what is selected. */
export function Panel({
  state,
  selection,
  commands,
  dark,
  onReplace,
}: {
  state: EditorState;
  selection: readonly Item[];
  commands: Commands;
  dark: boolean;
  /** Asks for another picture in the place of this one. */
  onReplace: (id: string) => void;
}) {
  const arrows = selection.filter(isArrow);
  const shapes = selection.filter(isShape);
  const pictures = selection.filter(isPicture);
  // A picture has a border when someone wants one, and its text is a caption.
  const photos = pictures.length > 0 && pictures.length === selection.length;
  const lined = shapes.filter(({ kind }) => kind !== "text");
  const { style } = commands;
  const width = common([...lined, ...arrows], (item) => item.lineWidth);
  const dash = common([...lined, ...arrows], (item) => item.lineStyle);
  const lineRows = (
    <>
      <Row label={t("Width")}>
        <Choice
          label={t("Width")}
          options={photos ? [0, ...LINE_WIDTHS] : LINE_WIDTHS}
          value={width}
          name={(one) =>
            one === 0
              ? t("None")
              : one === 1
                ? t("Thin")
                : one === 3
                  ? t("Thick")
                  : t("Normal")
          }
          icon={(one) => (one ? <WidthIcon width={one} /> : <Ban />)}
          onPick={(lineWidth) => style({ lineWidth })}
        />
      </Row>
      {(!photos || width !== 0) && (
        <Row label={t("Style")}>
          <Choice
            label={t("Style")}
            options={LINE_STYLES}
            value={dash}
            name={styleLabel}
            icon={(one) => <DashIcon style={one} />}
            onPick={(lineStyle) => style({ lineStyle })}
          />
        </Row>
      )}
    </>
  );
  const color = <ColorSection selection={selection} commands={commands} dark={dark} />;
  if (photos)
    return (
      <aside className="sk-figure-panel" aria-label={t("Options")}>
        <PictureSection
          pictures={pictures}
          cropping={state.crop !== null}
          commands={commands}
          onReplace={onReplace}
        />
        <LabelsSection pictures={pictures} state={state} commands={commands} />
        <Section title={t("Caption")}>
          {pictures.length === 1 && (
            <TextField item={pictures[0]!} label={t("Caption")} commands={commands} />
          )}
          <AlignRow shapes={pictures} commands={commands} />
        </Section>
        <TextSection
          items={pictures}
          label={state.label}
          commands={commands}
          typing={state.editing !== null}
        />
        <Section title={t("Border")}>{lineRows}</Section>
        {width !== 0 && color}
        <ArrangeSection
          state={state}
          selection={selection}
          shapes={shapes}
          commands={commands}
        />
      </aside>
    );
  return (
    <aside className="sk-figure-panel" aria-label={t("Options")}>
      <GridSection shapes={selection} cell={state.cell} commands={commands} />
      {color}
      {arrows.length > 0 ? (
        <Section title={shapes.length ? t("Line") : t("Arrow")}>
          {!shapes.length && <ArrowRows arrows={arrows} commands={commands} />}
          {lineRows}
        </Section>
      ) : (
        lined.length > 0 && <Section title={t("Line")}>{lineRows}</Section>
      )}
      {shapes.length > 0 && selection.every(isMute) ? null : shapes.length > 0 ? (
        <TextSection
          items={selection}
          shapes={shapes}
          commands={commands}
          typing={state.editing !== null}
          cell={state.cell}
        />
      ) : (
        <LabelSection
          key={arrows.map(({ id }) => id).join()}
          arrows={arrows}
          commands={commands}
          typing={state.editing !== null}
        />
      )}
      <ArrangeSection
        state={state}
        selection={selection}
        shapes={shapes}
        commands={commands}
      />
    </aside>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3>{title}</h3>
    {children}
  </section>
);
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="sk-figure-row">
    <span aria-hidden>{label}</span>
    {children}
  </div>
);

/** A few choices of which one is on. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  name,
  icon,
  typing = false,
  onPick,
}: {
  label: string;
  options: readonly T[];
  value: T | undefined;
  name: (option: T) => string;
  icon: (option: T) => ReactNode;
  /** Whether the field that is typed in keeps the keyboard. */
  typing?: boolean;
  onPick: (option: T) => void;
}) {
  return (
    <div className="sk-figure-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <IconButton
          key={option}
          label={name(option)}
          on={option === value}
          {...keepsField(typing)}
          onClick={() => onPick(option)}
        >
          {icon(option)}
        </IconButton>
      ))}
    </div>
  );
}

/** A button that shows a value and opens a list of others. */
function Pick<T extends string | number>({
  label,
  value,
  options,
  name = String,
  icon,
  onPick,
}: {
  label: string;
  value: T | undefined;
  options: readonly T[];
  name?: (option: T) => string;
  icon?: (option: T) => ReactNode;
  onPick: (option: T) => void;
}) {
  return (
    <button
      type="button"
      className="sk-figure-pick"
      aria-label={value === undefined ? label : `${label}: ${name(value)}`}
      aria-haspopup="menu"
      onClick={(event) => {
        const { right, bottom } = event.currentTarget.getBoundingClientRect();
        showMenu({
          x: right,
          y: bottom + 4,
          end: true,
          entries: options.map((option) => ({
            label: name(option),
            checked: option === value,
            ...(icon ? { icon: icon(option) } : {}),
            onSelect: () => onPick(option),
          })),
        });
      }}
    >
      {value !== undefined && icon && (
        <span className="sk-figure-shown">{icon(value)}</span>
      )}
      {value === undefined ? "–" : name(value)}
      <ChevronDown aria-hidden />
    </button>
  );
}

/* ---------- Pictures ---------- */

function PictureSection({
  pictures,
  cropping,
  commands,
  onReplace,
}: {
  pictures: readonly PictureShape[];
  cropping: boolean;
  commands: Commands;
  onReplace: (id: string) => void;
}) {
  const [only, more] = pictures;
  return (
    <Section title={t("Picture")}>
      {only && !more && (
        <div className="sk-figure-pair">
          <button
            type="button"
            className="sk-diagram-button"
            aria-pressed={cropping}
            onClick={() => (cropping ? commands.doneTyping() : commands.crop(only.id))}
          >
            <Crop aria-hidden />
            {t("Crop")}
          </button>
          <button
            type="button"
            className="sk-diagram-button sk-figure-replace"
            onClick={() => onReplace(only.id)}
          >
            <Image aria-hidden />
            {t("Replace…")}
          </button>
        </div>
      )}
      <Row label={t("Shape")}>
        <Choice
          label={t("Shape")}
          options={MASKS}
          value={common(pictures, ({ picture }) => picture.mask)}
          name={maskName}
          icon={(mask) => <MaskIcon mask={mask} />}
          onPick={commands.mask}
        />
      </Row>
      {only && !more && !cropping && hidesPart(only) && (
        <>
          <button
            type="button"
            className="sk-diagram-button sk-figure-wide"
            onClick={() => void commands.deleteHidden(only.id)}
          >
            {t("Delete the hidden part")}
          </button>
          <p className="sk-figure-note">
            {t("The file still holds all of the picture, so you can change the crop.")}
          </p>
        </>
      )}
      {only && !more && (
        <label className="sk-figure-about">
          {t("Description")}
          <textarea
            rows={2}
            maxLength={MOST_DESCRIPTION}
            value={only.picture.description}
            onChange={(event) => commands.describe(event.target.value)}
          />
          <small>{t("For people who can’t see the picture.")}</small>
        </label>
      )}
    </Section>
  );
}

/** The letters of a figure's parts, as journals ask for them: small ones or capitals. */
const LETTERS = ["", ..."abcdefgh", ..."ABCDEFGH"];

function LabelsSection({
  pictures,
  state: { tool, label },
  commands,
}: {
  pictures: readonly PictureShape[];
  state: EditorState;
  commands: Commands;
}) {
  const [only, more] = pictures;
  const letter = common(pictures, ({ picture }) => picture.letter);
  const show = common(pictures, ({ picture }) => picture.show);
  const labeled = pictures.some(({ picture }) => picture.labels.length > 0);
  const shown = only && !more ? visibleLabels(only) : [];
  return (
    <Section title={t("Labels")}>
      {only && !more && (
        <button
          type="button"
          className="sk-diagram-button sk-figure-wide"
          aria-pressed={tool === "label"}
          onClick={(event) => {
            // Without a pointer there is no spot to click on: it goes in the middle.
            if (event.detail === 0) commands.addLabel();
            else commands.labelSpots();
          }}
        >
          <Plus aria-hidden />
          {t("Label a spot")}
        </button>
      )}
      {only && shown.length > 0 && (
        <ul className="sk-figure-labels">
          {shown.map((index) => (
            <li key={index} aria-current={label === index || undefined}>
              <TextField
                item={only}
                spot={index}
                label={t("Label")}
                commands={commands}
              />
              <IconButton
                label={t("Delete label")}
                onClick={() => commands.removeLabel(index)}
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {labeled && (
        <div className="sk-figure-views" role="group" aria-label={t("Show labels as")}>
          {LABEL_VIEWS.map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={view === show}
              onClick={() => commands.showLabels(view)}
            >
              {viewName(view)}
            </button>
          ))}
        </div>
      )}
      <Row label={t("Panel letter")}>
        <Pick
          label={t("Panel letter")}
          value={letter}
          options={
            letter === undefined || LETTERS.includes(letter)
              ? LETTERS
              : [...LETTERS, letter]
          }
          name={(one) => one || t("None")}
          onPick={commands.letter}
        />
      </Row>
    </Section>
  );
}

/* ---------- Color ---------- */

function ColorSection({
  selection,
  commands,
  dark,
}: {
  selection: readonly Item[];
  commands: Commands;
  dark: boolean;
}) {
  const [open, setOpen] = useState(false);
  const color = common(selection, (item) => item.color);
  const own = typeof color === "object" ? color : null;
  const swatch = (of: Color) => {
    const { fill, line } = paintOf(of, dark);
    return { background: fill ?? "transparent", borderColor: line };
  };
  return (
    <Section title={t("Color")}>
      <div className="sk-figure-swatches" role="group" aria-label={t("Color")}>
        {COLORS.map((name) => (
          <button
            key={name}
            type="button"
            aria-label={colorName(name)}
            aria-pressed={color === name}
            title={colorName(name)}
            style={swatch(name)}
            onClick={() => {
              setOpen(false);
              commands.style({ color: name });
            }}
          />
        ))}
        <button
          type="button"
          className={own ? undefined : "is-new"}
          aria-label={t("Your own color")}
          aria-pressed={own !== null}
          aria-expanded={open}
          title={t("Your own color")}
          style={own ? swatch(own) : undefined}
          onClick={() => setOpen(!open)}
        >
          {!own && <Plus aria-hidden />}
        </button>
      </div>
      {open && (
        <OwnColors
          color={own ?? asOwn(color ?? "white")}
          filled={selection.some((item) => isShape(item) && item.kind !== "text")}
          onChange={(next) => commands.style({ color: next }, "own color")}
        />
      )}
    </Section>
  );
}

const asOwn = (color: Color): OwnColor => {
  const { fill, line } = paintOf(color);
  return { fill, line };
};

function OwnColors({
  color,
  filled,
  onChange,
}: {
  color: OwnColor;
  /** Whether what is selected has a fill at all: an arrow or a text has none. */
  filled: boolean;
  onChange: (color: OwnColor) => void;
}) {
  return (
    <div className="sk-figure-own">
      {filled && (
        <>
          <Row label={t("Fill")}>
            <ColorField
              label={t("Fill")}
              value={color.fill ?? "#ffffff"}
              off={color.fill === null}
              onChange={(fill) => onChange({ ...color, fill })}
            />
          </Row>
          <label className="sk-figure-row">
            <span>{t("No fill")}</span>
            <input
              type="checkbox"
              checked={color.fill === null}
              onChange={(event) =>
                onChange({ ...color, fill: event.target.checked ? null : "#ffffff" })
              }
            />
          </label>
        </>
      )}
      <Row label={t("Line")}>
        <ColorField
          label={t("Line")}
          value={color.line}
          onChange={(line) => onChange({ ...color, line })}
        />
      </Row>
    </div>
  );
}

/** The browser's color picker, and the color's code to type or copy. */
function ColorField({
  label,
  value,
  off = false,
  onChange,
}: {
  label: string;
  value: string;
  off?: boolean;
  onChange: (value: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <span className="sk-figure-color" data-off={off || undefined}>
      <input
        type="text"
        aria-label={`${label}: #`}
        value={typed ?? value}
        maxLength={7}
        spellCheck={false}
        onChange={(event) => {
          const next = event.target.value.trim();
          setTyped(next);
          const hex = /^#?([\da-f]{6})$/i.exec(next);
          if (hex) onChange(`#${hex[1]!.toLowerCase()}`);
        }}
        onBlur={() => setTyped(null)}
      />
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  );
}

/* ---------- Rows and columns ---------- */

const keyName = (key: Key) => (key === "" ? t("None") : key);
const classKindName = (kind: ClassKind) =>
  kind === "class"
    ? t("Class")
    : kind === "abstract"
      ? t("Abstract class")
      : kind === "interface"
        ? t("Interface")
        : t("Enumeration");

/** What only a table, lanes, a class or a database's table has. */
function GridSection({
  shapes: items,
  cell,
  commands,
}: {
  shapes: readonly Item[];
  cell: Cell | null;
  commands: Commands;
}) {
  const shapes = items.filter(hasGrid);
  const [only] = shapes;
  const kind = common(items, (item) => item.kind);
  if (!only || !kind) return null;
  const { regrid } = commands;
  const toggle = (
    label: string,
    on: boolean | undefined,
    change: (shape: Gridded, on: boolean) => Gridded,
  ) => ({ label, on, onClick: () => regrid((shape) => change(shape, !on)) });
  switch (kind) {
    case "table":
      return (
        <Section title={t("Table")}>
          <Row label={t("Headings")}>
            <div className="sk-figure-choice" role="group" aria-label={t("Headings")}>
              <IconButton
                {...toggle(
                  t("In the first row"),
                  common(shapes, ({ grid }) => grid.head),
                  (shape, on) => withHeadings(shape, "head", on),
                )}
              >
                <PanelTop />
              </IconButton>
              <IconButton
                {...toggle(
                  t("In the first column"),
                  common(shapes, ({ grid }) => grid.side),
                  (shape, on) => withHeadings(shape, "side", on),
                )}
              >
                <PanelLeft />
              </IconButton>
            </div>
          </Row>
          <Row label={t("Lines")}>
            <Choice
              label={t("Lines")}
              options={RULES}
              value={common(shapes, ({ grid }) => grid.lines)}
              name={rulesName}
              icon={(lines) => <RulesIcon lines={lines} />}
              onPick={(lines) =>
                regrid((shape) => ({ ...shape, grid: { ...shape.grid, lines } }))
              }
            />
          </Row>
          <Row label={t("Columns")}>
            <button
              type="button"
              className="sk-figure-pick is-plain"
              onClick={() => regrid(evened)}
            >
              {t("Same width")}
            </button>
          </Row>
        </Section>
      );
    case "lanes":
      return (
        <Section title={t("Lanes")}>
          <Row label={t("Direction")}>
            <Choice
              label={t("Direction")}
              options={["across", "down"]}
              value={common(shapes, ({ grid }) => (grid.side ? "across" : "down"))}
              name={(way) => (way === "across" ? t("Across") : t("Down"))}
              icon={(way) => (way === "across" ? <Rows3 /> : <Columns3 />)}
              onPick={(way) =>
                regrid((shape) =>
                  shape.grid.side === (way === "across") ? shape : flipped(shape),
                )
              }
            />
          </Row>
          <Row label={t("Show")}>
            <Toggles
              all={[
                toggle(
                  t("Title"),
                  common(shapes, ({ grid }) => grid.title > 0),
                  withTitle,
                ),
              ]}
            />
          </Row>
          {shapes.length === 1 && (
            <Row label={t("Add")}>
              <button
                type="button"
                className="sk-figure-pick is-plain"
                onClick={() => commands.grow(only.id, growsBy(only))}
              >
                {t("Lane")}
              </button>
            </Row>
          )}
        </Section>
      );
    case "class":
      return (
        <Section title={t("Class")}>
          <Row label={t("Kind")}>
            <Pick
              label={t("Kind")}
              value={common(shapes, classKind)}
              options={CLASS_KINDS}
              name={classKindName}
              onPick={(next) => regrid((shape) => withClassKind(shape, next))}
            />
          </Row>
          <Row label={t("Show")}>
            <Toggles
              all={[t("Attributes"), t("Methods")].map((label, part) =>
                toggle(
                  label,
                  common(shapes, ({ grid }) => grid.rows[part]! > 0),
                  (shape, on) => withPart(shape, part, on),
                ),
              )}
            />
          </Row>
        </Section>
      );
    case "entity":
      if (shapes.length !== 1 || !cell || cell.row < 0) return null;
      return (
        <Section title={t("Field")}>
          <Row label={t("Key")}>
            <div
              className="sk-figure-choice is-words"
              role="group"
              aria-label={t("Key")}
            >
              {KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="sk-figure-tool"
                  aria-pressed={keyOf(only, cell.row) === key}
                  title={
                    key === "PK"
                      ? t("Primary key")
                      : key === "FK"
                        ? t("Foreign key")
                        : undefined
                  }
                  {...keepsField(true)}
                  onClick={() => commands.key(key)}
                >
                  {keyName(key)}
                </button>
              ))}
            </div>
          </Row>
        </Section>
      );
    default:
      return null;
  }
}

/** Parts that are shown or not. */
const Toggles = ({
  all,
}: {
  all: readonly { label: string; on: boolean | undefined; onClick: () => void }[];
}) => (
  <span className="sk-figure-inserts">
    {all.map(({ label, on, onClick }) => (
      <button
        key={label}
        type="button"
        className="sk-figure-pick is-plain"
        aria-pressed={on ?? "mixed"}
        onClick={onClick}
      >
        {label}
      </button>
    ))}
  </span>
);

/* ---------- Text ---------- */

const TEXT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64];
const withOwn = (sizes: readonly number[], size: number | undefined) =>
  size === undefined || sizes.includes(size)
    ? sizes
    : [...sizes, size].sort((a, b) => a - b);

const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight };

function TextSection({
  items,
  shapes = [],
  label = null,
  commands,
  typing,
  cell = null,
}: {
  items: readonly Item[];
  /** The ones whose text has a side to go to. */
  shapes?: readonly Shape[];
  /** The label on a picture that is styled, instead of the picture's caption. */
  label?: number | null;
  commands: Commands;
  typing: boolean;
  /** The cell that is typed in. */
  cell?: Cell | null;
}) {
  const { style } = commands;
  const size = common(items, (item) => item.size);
  return (
    <Section title={t("Text")}>
      <Row label={t("Font")}>
        <Pick
          label={t("Font")}
          value={common(items, (item) => item.font)}
          options={FONTS}
          name={fontLabel}
          onPick={(font) => style({ font })}
        />
      </Row>
      <Row label={t("Size")}>
        <Pick
          label={t("Text size")}
          value={size}
          options={withOwn(TEXT_SIZES, size)}
          onPick={(next) => style({ size: next })}
        />
      </Row>
      <LooksRow items={items} label={label} commands={commands} typing={typing} />
      <SignsRow items={items} commands={commands} typing={typing} />
      {/* The names of lanes are always in the middle. */}
      {!shapes.every(({ kind }) => kind === "lanes") && (
        <AlignRow shapes={shapes} commands={commands} typing={typing} cell={cell} />
      )}
    </Section>
  );
}

const AlignRow = ({
  shapes,
  commands,
  typing = false,
  cell = null,
}: {
  shapes: readonly Shape[];
  commands: Commands;
  typing?: boolean;
  /** The cell that is typed in: its column is the one that is aligned. */
  cell?: Cell | null;
}) => (
  <Row label={t("Align")}>
    <Choice
      label={t("Align text")}
      options={ALIGNS}
      typing={typing}
      value={common(
        shapes.flatMap((shape): readonly Align[] =>
          !hasGrid(shape)
            ? [shape.align]
            : cell
              ? shape.grid.aligns.slice(cell.column, cell.column + 1)
              : shape.grid.aligns,
        ),
        (align) => align,
      )}
      name={(align) =>
        align === "left" ? t("Left") : align === "center" ? t("Center") : t("Right")
      }
      icon={(align) => {
        const Icon = ALIGN_ICONS[align];
        return <Icon />;
      }}
      onPick={(align) => commands.style({ align })}
    />
  </Row>
);

/** The field where text is typed keeps the keyboard, and with it the words that are selected. */
const keepsField = (typing: boolean) => {
  const keep = (event: { preventDefault: () => void }) => {
    if (typing) event.preventDefault();
  };
  return { onPointerDown: keep, onMouseDown: keep };
};

/** Bold, italic, and small letters above or below the others. */
function LooksRow({
  items,
  label: spot = null,
  commands,
  typing,
}: {
  items: readonly Item[];
  label?: number | null;
  commands: Commands;
  typing: boolean;
}) {
  const looks: readonly [TextLook, string, string | undefined, ReactNode][] = [
    ["bold", t("Bold"), `${MOD}B`, <Bold key="b" />],
    ["italic", t("Italic"), `${MOD}I`, <Italic key="i" />],
    ["up", t("Superscript"), undefined, <Superscript key="up" />],
    ["down", t("Subscript"), undefined, <Subscript key="down" />],
  ];
  return (
    <Row label={t("Style")}>
      <div className="sk-figure-choice" role="group" aria-label={t("Style")}>
        {looks.map(([look, label, shortcut, icon]) => (
          <IconButton
            key={look}
            label={label}
            shortcut={shortcut}
            on={hasLook(items, look, spot)}
            {...keepsField(typing)}
            onClick={() => (typing ? typeStyle(look) : commands.toggle(look))}
          >
            {icon}
          </IconButton>
        ))}
      </div>
    </Row>
  );
}

/** Letters and signs that aren't on a keyboard. */
const SIGNS = {
  greek: [..."αβγδεζηθκλμνπρστφχψωΓΔΣΩ"],
  signs: [..."±×·÷≤≥≠≈→←↔∞∑√′°∈∩∪∅∧∨¬∴"],
};

function SignsRow({
  items,
  commands,
  typing,
}: {
  items: readonly Item[];
  commands: Commands;
  typing: boolean;
}) {
  const [open, setOpen] = useState(false);
  // In a table they go where someone types.
  if (items.length !== 1 || (!typing && items.some(hasGrid))) return null;
  const insert = (sign: string) => {
    if (typing || document.activeElement?.matches(".sk-figure-input, .sk-figure-tex"))
      document.execCommand("insertText", false, sign);
    else commands.write(sign);
  };
  const group = (label: string, signs: readonly string[]) => (
    <div className="sk-figure-signs" role="group" aria-label={label}>
      {signs.map((sign) => (
        <button
          key={sign}
          type="button"
          {...keepsField(true)}
          onClick={() => insert(sign)}
        >
          {sign}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <Row label={t("Insert")}>
        <span className="sk-figure-inserts">
          <button
            type="button"
            className="sk-figure-pick"
            aria-expanded={open}
            {...keepsField(true)}
            onClick={() => setOpen(!open)}
          >
            {t("Signs")}
            <ChevronDown aria-hidden />
          </button>
          <button
            type="button"
            className="sk-figure-pick"
            {...keepsField(typing)}
            onClick={() => commands.addFormula()}
          >
            {t("Formula")}
          </button>
        </span>
      </Row>
      {open && (
        <>
          {group(t("Greek letters"), SIGNS.greek)}
          {group(t("Signs"), SIGNS.signs)}
        </>
      )}
    </>
  );
}

/* ---------- Arrows ---------- */

function ArrowRows({
  arrows,
  commands: { style },
}: {
  arrows: readonly Arrow[];
  commands: Commands;
}) {
  const ends = [
    ["startHead", t("Start")],
    ["endHead", t("End")],
  ] as const;
  return (
    <>
      <Row label={t("Route")}>
        <Choice
          label={t("Route")}
          options={ROUTES}
          value={common(arrows, ({ route }) => route)}
          name={routeName}
          icon={(route) => <RouteIcon route={route} />}
          onPick={(route) => style({ route })}
        />
      </Row>
      {ends.map(([end, label]) => (
        <Row key={end} label={label}>
          <Pick
            label={label}
            options={HEADS}
            value={common(arrows, (arrow) => arrow[end])}
            name={headName}
            icon={(head) => <HeadIcon head={head} start={end === "startHead"} />}
            onPick={(head) => style({ [end]: head })}
          />
        </Row>
      ))}
    </>
  );
}

/** The words of one item, or of a label on it, on a single line. */
function TextField({
  item,
  spot = null,
  label,
  commands,
}: {
  item: Item;
  /** Which label on a picture. */
  spot?: number | null;
  label: string;
  commands: Commands;
}) {
  const words = wordsOf(item, spot);
  return (
    <input
      className="sk-figure-input"
      aria-label={label}
      value={onOneLine(words)}
      onFocus={() => commands.selectLabel(spot)}
      onChange={(event) =>
        commands.rewrite(
          item.id,
          spot,
          retyped(words, event.target.value),
          `label ${item.id} ${spot}`,
        )
      }
      onBlur={() => {
        if (spot !== null && !textOf(words).trim()) commands.removeLabel(spot);
        else commands.setTyped(item.id, spot);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing)
          event.currentTarget.blur();
      }}
    />
  );
}

function LabelSection({
  arrows,
  commands,
  typing,
}: {
  arrows: readonly Arrow[];
  commands: Commands;
  typing: boolean;
}) {
  const [only] = arrows;
  const size = common(arrows, (arrow) => arrow.size);
  if (!only) return null;
  return (
    <Section title={t("Label")}>
      {arrows.length === 1 && (
        <TextField item={only} label={t("Label")} commands={commands} />
      )}
      <Row label={t("Size")}>
        <Pick
          label={t("Text size")}
          value={size}
          options={withOwn(TEXT_SIZES, size)}
          onPick={(next) => commands.style({ size: next })}
        />
      </Row>
      <LooksRow items={arrows} commands={commands} typing={typing} />
      <SignsRow items={arrows} commands={commands} typing={typing} />
    </Section>
  );
}

/* ---------- Arranging ---------- */

function ArrangeSection({
  state: { drawing, selected },
  selection,
  shapes,
  commands,
}: {
  state: EditorState;
  selection: readonly Item[];
  shapes: readonly Shape[];
  commands: Commands;
}) {
  const together = isGroup(drawing, selected);
  const several = shapes.length > 1 && !together;
  const sized = shapes.length === selection.length && shapes.length > 0;
  return (
    <Section title={t("Arrange")}>
      {several && (
        <>
          <Row label={t("Align")}>
            <div className="sk-figure-choice" role="group" aria-label={t("Align")}>
              <IconButton
                label={t("Align left")}
                onClick={() => commands.align("left")}
              >
                <AlignStartVertical />
              </IconButton>
              <IconButton
                label={t("Align centers")}
                onClick={() => commands.align("center")}
              >
                <AlignCenterVertical />
              </IconButton>
              <IconButton
                label={t("Align right")}
                onClick={() => commands.align("right")}
              >
                <AlignEndVertical />
              </IconButton>
            </div>
          </Row>
          <Row label="">
            <div className="sk-figure-choice" role="group" aria-label={t("Align")}>
              <IconButton label={t("Align tops")} onClick={() => commands.align("top")}>
                <AlignStartHorizontal />
              </IconButton>
              <IconButton
                label={t("Align middles")}
                onClick={() => commands.align("middle")}
              >
                <AlignCenterHorizontal />
              </IconButton>
              <IconButton
                label={t("Align bottoms")}
                onClick={() => commands.align("bottom")}
              >
                <AlignEndHorizontal />
              </IconButton>
            </div>
          </Row>
        </>
      )}
      {several && shapes.length > 2 && (
        <Row label={t("Spread evenly")}>
          <div
            className="sk-figure-choice"
            role="group"
            aria-label={t("Spread evenly")}
          >
            <IconButton
              label={t("Spread evenly from left to right")}
              onClick={() => commands.spread("x")}
            >
              <AlignHorizontalSpaceAround />
            </IconButton>
            <IconButton
              label={t("Spread evenly from top to bottom")}
              onClick={() => commands.spread("y")}
            >
              <AlignVerticalSpaceAround />
            </IconButton>
          </div>
        </Row>
      )}
      {shapes.some(mayTurn) && (
        <Row label={t("Turn")}>
          <div className="sk-figure-choice" role="group" aria-label={t("Turn")}>
            <IconButton label={t("Turn left")} onClick={() => commands.turn(true)}>
              <RotateCcw />
            </IconButton>
            <IconButton label={t("Turn right")} onClick={() => commands.turn()}>
              <RotateCw />
            </IconButton>
          </div>
        </Row>
      )}
      <Row label={t("Order")}>
        <div className="sk-figure-choice" role="group" aria-label={t("Order")}>
          <IconButton
            label={t("Bring to front")}
            shortcut="]"
            onClick={() => commands.order("front")}
          >
            <OrderIcon to="front" />
          </IconButton>
          <IconButton
            label={t("Send to back")}
            shortcut="["
            onClick={() => commands.order("back")}
          >
            <OrderIcon to="back" />
          </IconButton>
        </div>
      </Row>
      {(selection.length > 1 || together) && (
        <Row label={t("Group")}>
          <div className="sk-figure-choice" role="group" aria-label={t("Group")}>
            {together ? (
              <IconButton
                label={t("Ungroup")}
                shortcut={`${SHIFT_MOD}G`}
                onClick={commands.ungroup}
              >
                <Ungroup />
              </IconButton>
            ) : (
              <IconButton
                label={t("Group")}
                shortcut={`${MOD}G`}
                onClick={commands.group}
              >
                <Group />
              </IconButton>
            )}
          </div>
        </Row>
      )}
      {sized && !together && (
        <Row label={t("Size")}>
          <span className="sk-figure-size">
            <NumberField
              key={`width ${[...selected].join()}`}
              label={t("Width")}
              value={common(shapes, ({ width }) => width)}
              onChange={(width) => commands.size({ width })}
            />
            ×
            <NumberField
              key={`height ${[...selected].join()}`}
              label={t("Height")}
              value={common(shapes, ({ height }) => height)}
              onChange={(height) => commands.size({ height })}
            />
          </span>
        </Row>
      )}
    </Section>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const dropped = useRef(false);
  const shown = value === undefined ? "" : String(Math.round(value));
  const keep = () => {
    const next = Math.round(Number(typed));
    setTyped(null);
    if (!dropped.current && typed && next >= 8 && next <= 10_000 && next !== value)
      onChange(next);
    dropped.current = false;
  };
  return (
    <input
      inputMode="numeric"
      aria-label={label}
      value={typed ?? shown}
      placeholder="–"
      onChange={(event) => setTyped(event.target.value.replace(/\D/g, ""))}
      onFocus={(event) => event.target.select()}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key === "Enter") keep();
        if (event.key === "Escape") {
          event.stopPropagation();
          dropped.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}
