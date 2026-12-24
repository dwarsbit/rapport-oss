import { t } from "@scholarkit/i18n";
import type {
  ColorName,
  FontName,
  Head,
  LabelView,
  LineStyle,
  Mask,
  Route,
  ShapeKind,
} from "../model";

const mac =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** A shortcut as this computer's keys are written: `keys("Shift", "Z")` with ⌘ or Ctrl. */
export const MOD = mac ? "⌘" : "Ctrl+";
export const SHIFT_MOD = mac ? "⇧⌘" : "Ctrl+Shift+";
export const ALT_MOD = mac ? "⌥⌘" : "Ctrl+Alt+";
export const DELETE = mac ? "⌫" : "Del";
export const isMod = (event: { metaKey: boolean; ctrlKey: boolean }) =>
  mac ? event.metaKey : event.ctrlKey;

export const shapeName = (kind: ShapeKind): string => {
  switch (kind) {
    case "rectangle":
      return t("Rectangle");
    case "rounded":
      return t("Rounded rectangle");
    case "pill":
      return t("Pill");
    case "ellipse":
      return t("Ellipse");
    case "diamond":
      return t("Diamond");
    case "triangle":
      return t("Triangle");
    case "parallelogram":
      return t("Parallelogram");
    case "hexagon":
      return t("Hexagon");
    case "cylinder":
      return t("Cylinder");
    case "document":
      return t("Document");
    case "brace":
      return t("Brace");
    case "frame":
      return t("Frame");
    case "text":
      return t("Text");
    case "picture":
      return t("Picture");
  }
};

export const maskName = (mask: Mask): string =>
  mask === "rectangle"
    ? t("Rectangle")
    : mask === "rounded"
      ? t("Rounded rectangle")
      : t("Circle");

export const viewName = (view: LabelView): string =>
  view === "lines" ? t("Lines") : view === "numbers" ? t("Numbers") : t("On top");

export const colorName = (color: ColorName): string => {
  switch (color) {
    case "white":
      return t("White");
    case "gray":
      return t("Gray");
    case "petrol":
      return t("Petrol");
    case "ochre":
      return t("Ochre");
    case "rust":
      return t("Rust");
    case "plum":
      return t("Plum");
    case "moss":
      return t("Moss");
    case "slate":
      return t("Slate");
    case "raspberry":
      return t("Raspberry");
  }
};

export const fontLabel = (font: FontName): string =>
  font === "sans" ? t("Sans") : font === "serif" ? t("Serif") : t("Mono");

export const styleLabel = (style: LineStyle): string =>
  style === "solid" ? t("Solid") : style === "dashed" ? t("Dashed") : t("Dotted");

export const routeName = (route: Route): string =>
  route === "straight"
    ? t("Straight")
    : route === "corners"
      ? t("With corners")
      : t("Curved");

export const headName = (head: Head): string => {
  switch (head) {
    case "none":
      return t("No arrowhead");
    case "open":
      return t("Open arrowhead");
    case "filled":
      return t("Filled arrowhead");
    case "dot":
      return t("Dot");
  }
};
