import type { ReactNode } from "react";
import { PhoneHeader } from "./PhoneHeader";

/** How wide each placeholder row's two lines are, in percent: uneven, as real rows are. */
const ROWS = [
  [62, 34],
  [48, 40],
  [70, 28],
  [54, 36],
  [66, 30],
  [44, 38],
];

/**
 * A screen that is still opening: its header and title as they will be, and grey rows where its
 * list comes. It takes the place of a blank screen with a spinner, so the screen slides in
 * with its shape and the rows fill in.
 */
export function PhoneSkeleton({
  icon,
  place,
  title,
  status,
  rows = 6,
  foot,
  children,
}: {
  icon: ReactNode;
  /** What is opening, as in the header: the project's name. */
  place: string;
  /** The screen's title, where it is known already. */
  title?: string;
  /** What is happening, for screen readers: "Opening Thesis…". */
  status: string;
  /** How many rows to draw. */
  rows?: number;
  /** What stays at the foot of the screen, such as the tab bar. */
  foot?: ReactNode;
  /** A way out under the rows, such as a link back to the list. */
  children?: ReactNode;
}) {
  return (
    <div className="phone-shell phone-skeleton" aria-busy>
      <div className="phone-top">
        <PhoneHeader icon={icon} place={place} />
        {title ? (
          <h1 className="phone-title">{title}</h1>
        ) : (
          <span className="phone-bone phone-bone-title" aria-hidden />
        )}
      </div>
      <div className={foot ? "phone-view" : "phone-skeleton-body"}>
        <div className="phone-scroll">
          <p role="status" className="sr-only">
            {status}
          </p>
          <div className="phone-bones" aria-hidden>
            {Array.from({ length: rows }, (_, index) => {
              const [first, second] = ROWS[index % ROWS.length] ?? [60, 30];
              return (
                <div key={index} className="phone-bone-row">
                  <span className="phone-bone phone-bone-tile" />
                  <span className="phone-bone-text">
                    <span className="phone-bone" style={{ width: `${first}%` }} />
                    <span
                      className="phone-bone phone-bone-small"
                      style={{ width: `${second}%` }}
                    />
                  </span>
                </div>
              );
            })}
          </div>
          {children && <div className="phone-skeleton-out">{children}</div>}
        </div>
      </div>
      {foot}
    </div>
  );
}
