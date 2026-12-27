import { t } from "@scholarkit/i18n";
import { useMemo, useState } from "react";
import type { Drawing } from "../model";
import { sceneOf } from "../scene";
import { TEMPLATES, type Template } from "../templates";
import { Marks } from "./Marks";
import type { Viewport } from "./viewport";

/** One template: its picture, what it is for, and which version of it. */
function Card({
  template: { name, about, versions, draw },
  dark,
  onPick,
}: {
  template: Template;
  dark: boolean;
  onPick: (drawing: Drawing) => void;
}) {
  const [version, setVersion] = useState(0);
  const drawing = useMemo(() => draw(version), [draw, version]);
  const { box, marks } = useMemo(() => sceneOf(drawing, dark), [drawing, dark]);
  return (
    <div className="sk-figure-card">
      <button type="button" onClick={() => onPick(drawing)}>
        <svg aria-hidden viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}>
          <Marks marks={marks} />
        </svg>
        <b>{name()}</b>
        <span>{about()}</span>
      </button>
      {versions && (
        <div className="sk-figure-versions" role="group" aria-label={versions.label()}>
          {versions.options.map((option, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === version}
              onClick={() => setVersion(i)}
            >
              {option()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The templates: on the empty sheet, or floating over a drawing they can be added to. */
export function Templates({
  start,
  asks,
  size,
  dark,
  onPick,
}: {
  start: boolean;
  /** The bar to describe a diagram in shows below them. */
  asks: boolean;
  size: Viewport["size"];
  dark: boolean;
  onPick: (drawing: Drawing) => void;
}) {
  return (
    <div
      className={start ? "sk-figure-start" : "sk-figure-templates"}
      role="group"
      aria-label={t("Templates")}
      // As large as the sheet, which the panel at the right makes smaller.
      style={start ? size : { maxWidth: size.width - 76, maxHeight: size.height - 28 }}
    >
      {start && (
        <div className="sk-figure-lead">
          <h2>{t("Start with a template")}</h2>
          <p>
            {asks
              ? t(
                  "Or describe your diagram below, or pick a tool at the left and draw.",
                )
              : t("Or pick a tool at the left and draw.")}
          </p>
        </div>
      )}
      <div className="sk-figure-cards">
        {TEMPLATES.map((template) => (
          <Card key={template.id} template={template} dark={dark} onPick={onPick} />
        ))}
      </div>
    </div>
  );
}
