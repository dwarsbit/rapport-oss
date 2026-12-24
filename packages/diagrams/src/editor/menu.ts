import { t } from "@scholarkit/i18n";
import type { MenuItem } from "@scholarkit/menu";
import { isPicture, textOf, type Item, type Point } from "../model";
import { isGroup } from "./arrange";
import { copiedStyle } from "./clipboard";
import type { Commands } from "./commands";
import { ALT_MOD, DELETE, MOD, SHIFT_MOD } from "./names";
import type { EditorState } from "./store";

/** The right-click menu: for what is selected, or for the sheet. */
export function menuOf(
  { drawing, selected, label }: EditorState,
  selection: readonly Item[],
  commands: Commands,
  copy: (cut: boolean) => void,
  at: Point | undefined,
  replace: (id: string) => void,
): MenuItem[] {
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
    ...(selection.length === 1 && only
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
                  : textOf(only.text)
                    ? t("Edit text")
                    : t("Add text"),
            shortcut: "Enter",
            onSelect: () => commands.type(only.id),
          },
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
