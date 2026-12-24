import { t } from "@scholarkit/i18n";
import type { MenuItem } from "@scholarkit/menu";
import {
  firstOf,
  inserted,
  mayChange,
  reordered,
  without,
  type Axis,
  type Cell,
  type Changed,
} from "../grid";
import {
  hasGrid,
  isMute,
  isPicture,
  textOf,
  type Gridded,
  type Item,
  type Point,
} from "../model";
import { isGroup, mayTurn } from "./arrange";
import { copiedStyle } from "./clipboard";
import { canTidy, type Commands } from "./commands";
import { ALT_MOD, DELETE, MOD, SHIFT, SHIFT_MOD } from "./names";
import type { EditorState } from "./store";

/** What can be done with a row, a column or a lane. */
export function gridMenu(
  shape: Gridded,
  axis: Axis,
  index: number,
  commands: Commands,
): MenuItem[] {
  const { grid, id } = shape;
  const count = axis === "row" ? grid.rows.length : grid.columns.length;
  const first = firstOf(shape, axis);
  const down = axis === "row";
  const change = (make: (now: Gridded) => Changed | null) => () =>
    commands.regridOne(id, axis, make);
  return [
    {
      label: down ? t("Insert above") : t("Insert left"),
      disabled: index < first,
      onSelect: change((now) => inserted(now, axis, index)),
    },
    {
      label: down ? t("Insert below") : t("Insert right"),
      onSelect: change((now) => inserted(now, axis, index + 1)),
    },
    "separator",
    {
      label: down ? t("Move up") : t("Move left"),
      disabled: index <= first,
      onSelect: change((now) => reordered(now, axis, index, index - 1)),
    },
    {
      label: down ? t("Move down") : t("Move right"),
      disabled: index < first || index >= count - 1,
      onSelect: change((now) => reordered(now, axis, index, index + 1)),
    },
    "separator",
    {
      label:
        shape.kind === "lanes"
          ? t("Delete lane")
          : down
            ? t("Delete row")
            : t("Delete column"),
      destructive: true,
      disabled: count < 2,
      onSelect: change((now) => without(now, axis, index)),
    },
  ];
}
/** The same for the cell someone clicked. */
const cellMenus = (shape: Gridded, cell: Cell, commands: Commands): MenuItem[] =>
  (["row", "column"] as const)
    .filter((axis) => cell.row >= 0 && mayChange(shape, axis))
    .map((axis) => ({
      label:
        shape.kind === "lanes" ? t("Lane") : axis === "row" ? t("Row") : t("Column"),
      items: gridMenu(shape, axis, axis === "row" ? cell.row : cell.column, commands),
    }));

/** The right-click menu: for what is selected, or for the sheet. */
export function menuOf(
  state: EditorState,
  selection: readonly Item[],
  commands: Commands,
  copy: (cut: boolean) => void,
  /** The place on the sheet, where nothing is selected. */
  at: Point | undefined,
  replace: (id: string) => void,
  /** The cell under the pointer. */
  cell: Cell | null = null,
): MenuItem[] {
  const { drawing, selected, label } = state;
  const tidy: MenuItem = {
    label: t("Tidy up"),
    shortcut: `${SHIFT}T`,
    disabled: !canTidy(state),
    onSelect: commands.tidy,
  };
  const paste: MenuItem = {
    label: t("Paste"),
    shortcut: `${MOD}V`,
    onSelect: () => void commands.pasteFromMenu(at),
  };
  if (!selection.length)
    return [
      paste,
      "separator",
      {
        label: t("Select all"),
        shortcut: `${MOD}A`,
        disabled: !drawing.items.length,
        onSelect: commands.selectAll,
      },
      tidy,
    ];
  const [only] = selection;
  if (label !== null && only && isPicture(only))
    return [
      {
        label: t("Edit label"),
        shortcut: "Enter",
        onSelect: () => commands.type(only.id, null, label),
      },
      {
        label: t("Place automatically"),
        disabled: !only.picture.labels[label]?.to,
        onSelect: () => commands.placeLabel(label),
      },
      "separator",
      {
        label: t("Delete label"),
        shortcut: DELETE,
        destructive: true,
        onSelect: () => commands.removeLabel(label),
      },
    ];
  const together = isGroup(drawing, selected);
  return [
    ...(selection.length === 1 && only && !isMute(only)
      ? [
          {
            label:
              only.kind === "arrow"
                ? textOf(only.text)
                  ? t("Edit label")
                  : t("Add label")
                : only.kind === "picture"
                  ? textOf(only.text)
                    ? t("Edit caption")
                    : t("Add caption")
                  : hasGrid(only) || textOf(only.text)
                    ? t("Edit text")
                    : t("Add text"),
            shortcut: "Enter",
            onSelect: () => commands.type(only.id, null, cell),
          },
          ...(cell && hasGrid(only) ? cellMenus(only, cell, commands) : []),
          ...(only.kind === "picture"
            ? [
                { label: t("Label a spot"), onSelect: () => commands.labelSpots() },
                { label: t("Crop"), onSelect: () => commands.crop(only.id) },
                { label: t("Replace…"), onSelect: () => replace(only.id) },
              ]
            : []),
          "separator" as const,
        ]
      : []),
    { label: t("Cut"), shortcut: `${MOD}X`, onSelect: () => copy(true) },
    { label: t("Copy"), shortcut: `${MOD}C`, onSelect: () => copy(false) },
    paste,
    { label: t("Duplicate"), shortcut: `${MOD}D`, onSelect: commands.duplicate },
    "separator",
    { label: t("Copy style"), shortcut: `${ALT_MOD}C`, onSelect: commands.copyStyle },
    {
      label: t("Paste style"),
      shortcut: `${ALT_MOD}V`,
      disabled: !copiedStyle(),
      onSelect: commands.pasteStyle,
    },
    "separator",
    ...(selection.some(mayTurn)
      ? [
          { label: t("Turn left"), onSelect: () => commands.turn(true) },
          { label: t("Turn right"), onSelect: () => commands.turn() },
        ]
      : []),
    ...(selection.length > 1 && !tidy.disabled ? [tidy] : []),
    ...(selection.length > 1 && !together
      ? [{ label: t("Group"), shortcut: `${MOD}G`, onSelect: commands.group }]
      : []),
    ...(selection.some(({ groups }) => groups.length)
      ? [{ label: t("Ungroup"), shortcut: `${SHIFT_MOD}G`, onSelect: commands.ungroup }]
      : []),
    {
      label: t("Order"),
      items: [
        {
          label: t("Bring to front"),
          shortcut: "]",
          onSelect: () => commands.order("front"),
        },
        {
          label: t("Bring forward"),
          shortcut: `${MOD}]`,
          onSelect: () => commands.order("forward"),
        },
        {
          label: t("Send backward"),
          shortcut: `${MOD}[`,
          onSelect: () => commands.order("backward"),
        },
        {
          label: t("Send to back"),
          shortcut: "[",
          onSelect: () => commands.order("back"),
        },
      ],
    },
    "separator",
    {
      label: t("Delete"),
      shortcut: DELETE,
      destructive: true,
      onSelect: commands.remove,
    },
  ];
}
