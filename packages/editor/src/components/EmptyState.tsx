import type { ReactNode } from "react";
import { Illustration, type IllustrationName } from "@scholarkit/illustrations";

/**
 * What a view shows when it has nothing: a drawing or an icon, a label of a few words and at most
 * one button. The same in every app. `help` is for what the reader can't do without, such as why
 * something failed. A main view that starts empty takes a drawing (`illustration`), in the app's
 * own color; a smaller one keeps the icon. It sits in the middle of the view, in a flex parent as
 * well as in a plain scroller with a height.
 */
export function EmptyState({
  illustration,
  icon,
  title,
  help,
  children,
}: {
  illustration?: IllustrationName;
  icon?: ReactNode;
  title: string;
  help?: string;
  /** The one action that fills the view. */
  children?: ReactNode;
}) {
  return (
    <div className="grid h-full min-h-0 flex-1 place-items-center overflow-y-auto p-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-2">
        {illustration ? (
          <Illustration name={illustration} width={160} className="mb-1" />
        ) : (
          icon && (
            <span className="grid size-10 place-items-center rounded-full bg-tint-soft text-tint-foreground [&>svg]:size-5">
              {icon}
            </span>
          )
        )}
        <p className="mt-1 text-sm font-medium">{title}</p>
        {help && <p className="text-[13px] text-muted-foreground">{help}</p>}
        {children && <div className="mt-2">{children}</div>}
      </div>
    </div>
  );
}
