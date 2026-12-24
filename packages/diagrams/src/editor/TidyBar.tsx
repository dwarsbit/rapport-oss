import { t } from "@scholarkit/i18n";
import { ArrowDown, ArrowRight, Undo2 } from "lucide-react";
import type { Way } from "../tidy";
import type { Commands } from "./commands";
import { MOD } from "./names";
import { mayStillTidy, type EditorState } from "./store";

const ways = (): readonly { way: Way; name: string; icon: typeof ArrowDown }[] => [
  { way: "down", name: t("Down"), icon: ArrowDown },
  { way: "right", name: t("To the right"), icon: ArrowRight },
];

/** What shows after "Tidy up", until something else is done: the other way, and back. */
export function TidyBar({
  state,
  commands,
  onDone,
}: {
  state: EditorState;
  commands: Commands;
  /** The bar goes away: the keyboard has to go somewhere else. */
  onDone: () => void;
}) {
  const tidy = mayStillTidy(state) ? state.tidy : null;
  const changed = tidy !== null && tidy.before !== tidy.after;
  const words = tidy && (changed ? t("Tidied up") : t("Already tidy"));
  return (
    <>
      <div className="sk-figure-said" role="status">
        {words}
      </div>
      {tidy && (
        <div
          className="sk-figure-float sk-figure-tidied"
          role="group"
          aria-label={t("Tidy up")}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            commands.keepTidy();
            onDone();
          }}
        >
          <span>{words}</span>
          {tidy.way && (
            <div className="sk-figure-choice is-words">
              {ways().map(({ way, name, icon: Icon }) => (
                <button
                  key={way}
                  type="button"
                  className="sk-figure-tool"
                  aria-pressed={tidy.way === way}
                  onClick={() => commands.tidyTo(way)}
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </div>
          )}
          {changed && (
            <button
              type="button"
              className="sk-figure-tool"
              title={`${t("Undo")} (${MOD}Z)`}
              onClick={() => {
                commands.undo();
                onDone();
              }}
            >
              <Undo2 />
              {t("Undo")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
