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
  Bold,
  ChevronDown,
  Group,
  Italic,
  Plus,
  Ungroup,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  ALIGNS,
  COLORS,
  FONTS,
  HEADS,
  isArrow,
  isShape,
  LINE_STYLES,
  LINE_WIDTHS,
  ROUTES,
  textOf,
  type Arrow,
  type Color,
  type Item,
  type OwnColor,
  type Shape,
} from "../model";
import { paintOf } from "../paint";
import { isGroup } from "./arrange";
import { hasStyle, type Commands } from "./commands";
import { DashIcon, HeadIcon, OrderIcon, RouteIcon, WidthIcon } from "./icons";
import {
  colorName,
  fontLabel,
  headName,
  MOD,
  routeName,
  SHIFT_MOD,
  styleLabel,
} from "./names";
import type { EditorState } from "./store";
import { typeStyle } from "./TextBox";
import { IconButton } from "./Tools";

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
}: {
  state: EditorState;
  selection: readonly Item[];
  commands: Commands;
  dark: boolean;
}) {
  const arrows = selection.filter(isArrow);
  const shapes = selection.filter(isShape);
  const lined = shapes.filter(({ kind }) => kind !== "text");
  const { style } = commands;
  const width = common([...lined, ...arrows], (item) => item.lineWidth);
  const dash = common([...lined, ...arrows], (item) => item.lineStyle);
  const lineRows = (
    <>
      <Row label={t("Width")}>
        <Choice
          label={t("Width")}
          options={LINE_WIDTHS}
          value={width}
          name={(one) => (one === 1 ? t("Thin") : one === 3 ? t("Thick") : t("Normal"))}
          icon={(one) => <WidthIcon width={one} />}
          onPick={(lineWidth) => style({ lineWidth })}
        />
      </Row>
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
    </>
  );
  return (
    <aside className="sk-figure-panel" aria-label={t("Options")}>
      <ColorSection selection={selection} commands={commands} dark={dark} />
      {arrows.length > 0 ? (
        <Section title={shapes.length ? t("Line") : t("Arrow")}>
          {!shapes.length && <ArrowRows arrows={arrows} commands={commands} />}
          {lineRows}
        </Section>
      ) : (
        lined.length > 0 && <Section title={t("Line")}>{lineRows}</Section>
      )}
      {shapes.length > 0 ? (
        <TextSection
          items={selection}
          shapes={shapes}
          commands={commands}
          typing={state.editing !== null}
        />
      ) : (
        <LabelSection
          key={arrows.map(({ id }) => id).join()}
          arrows={arrows}
          commands={commands}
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
function Choice<T extends string | number>({
  label,
  options,
  value,
  name,
  icon,
  onPick,
}: {
  label: string;
  options: readonly T[];
  value: T | undefined;
  name: (option: T) => string;
  icon: (option: T) => ReactNode;
  onPick: (option: T) => void;
}) {
  return (
    <div className="sk-figure-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <IconButton
          key={option}
          label={name(option)}
          on={option === value}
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
  onPick,
}: {
  label: string;
  value: T | undefined;
  options: readonly T[];
  name?: (option: T) => string;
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
            onSelect: () => onPick(option),
          })),
        });
      }}
    >
      {value === undefined ? "–" : name(value)}
      <ChevronDown aria-hidden />
    </button>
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

/* ---------- Text ---------- */

const TEXT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64];
const withOwn = (sizes: readonly number[], size: number | undefined) =>
  size === undefined || sizes.includes(size)
    ? sizes
    : [...sizes, size].sort((a, b) => a - b);

const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight };

function TextSection({
  items,
  shapes,
  commands,
  typing,
}: {
  items: readonly Item[];
  shapes: readonly Shape[];
  commands: Commands;
  typing: boolean;
}) {
  const { style } = commands;
  const size = common(items, (item) => item.size);
  const set = (which: "bold" | "italic") =>
    typing ? typeStyle(which) : commands.toggle(which);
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
      <Row label={t("Style")}>
        <div className="sk-figure-choice" role="group" aria-label={t("Style")}>
          {(
            [
              ["bold", t("Bold"), "B", <Bold key="b" />],
              ["italic", t("Italic"), "I", <Italic key="i" />],
            ] as const
          ).map(([which, label, key, icon]) => (
            <IconButton
              key={which}
              label={label}
              shortcut={`${MOD}${key}`}
              on={hasStyle(items, which)}
              // The field keeps the keyboard, and with it the words that are selected.
              onPointerDown={(event) => {
                if (typing) event.preventDefault();
              }}
              onMouseDown={(event) => {
                if (typing) event.preventDefault();
              }}
              onClick={() => set(which)}
            >
              {icon}
            </IconButton>
          ))}
        </div>
      </Row>
      <Row label={t("Align")}>
        <Choice
          label={t("Align text")}
          options={ALIGNS}
          value={common(shapes, (shape) => shape.align)}
          name={(align) =>
            align === "left" ? t("Left") : align === "center" ? t("Center") : t("Right")
          }
          icon={(align) => {
            const Icon = ALIGN_ICONS[align];
            return <Icon />;
          }}
          onPick={(align) => style({ align })}
        />
      </Row>
    </Section>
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
          <Choice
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

function LabelSection({
  arrows,
  commands,
}: {
  arrows: readonly Arrow[];
  commands: Commands;
}) {
  const [only] = arrows;
  const size = common(arrows, (arrow) => arrow.size);
  if (!only) return null;
  return (
    <Section title={t("Label")}>
      {arrows.length === 1 && (
        <input
          className="sk-figure-input"
          aria-label={t("Label")}
          value={textOf(only.text).replaceAll("\n", " ")}
          onChange={(event) => {
            const text = event.target.value;
            const [first] = only.text;
            commands.style(
              { text: text ? [{ ...first, text }] : [] },
              `label ${only.id}`,
            );
          }}
        />
      )}
      <Row label={t("Size")}>
        <Pick
          label={t("Text size")}
          value={size}
          options={withOwn(TEXT_SIZES, size)}
          onPick={(next) => commands.style({ size: next })}
        />
      </Row>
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
