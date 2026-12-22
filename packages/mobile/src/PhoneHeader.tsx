import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The top of a phone screen, under the status bar: on the left what is open (a degree, a
 * project, with the app's icon), which opens the picker; on the right the screen's buttons and
 * the account's avatar.
 */
export function PhoneHeader({
  icon,
  place,
  pickLabel,
  onPick,
  children,
}: {
  icon: ReactNode;
  /** What is open, such as "Physics bachelor · Year 2". */
  place: string;
  /** What the picker does, for screen readers, such as "Switch degree". */
  pickLabel?: string;
  /** Opens the picker; without it, the place is only a name (an app with nothing to pick). */
  onPick?: () => void;
  /** The buttons at the end: an add button, the avatar. */
  children?: ReactNode;
}) {
  if (!onPick)
    return (
      <header className="phone-header">
        <span className="phone-place">
          <span className="phone-place-icon">{icon}</span>
          <span className="phone-place-name">{place}</span>
        </span>
        <span className="phone-header-end">{children}</span>
      </header>
    );
  return (
    <header className="phone-header">
      <button
        type="button"
        className="phone-place"
        aria-label={pickLabel}
        onClick={onPick}
      >
        <span className="phone-place-icon">{icon}</span>
        <span className="phone-place-name">{place}</span>
        <ChevronDown aria-hidden className="phone-place-chevron" />
      </button>
      <span className="phone-header-end">{children}</span>
    </header>
  );
}

/** A round button in the header, such as Add. */
export function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="phone-round" aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}
