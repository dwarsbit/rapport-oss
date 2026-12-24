import { useEffect, useId, useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { haptic } from "./haptics";

/**
 * A titled group of rows, as on the phone's settings screens: the title in small muted type,
 * an optional link at its end, and the rows on a card with rounded corners.
 */
export function Section({
  title,
  end,
  children,
}: {
  title: ReactNode;
  /** At the title's end: a link such as "All 5", or a pill. */
  end?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="phone-group" aria-labelledby={id}>
      <h2 className="phone-group-title">
        <span id={id}>{title}</span>
        {end}
      </h2>
      <div className="phone-card">{children}</div>
    </section>
  );
}

/** A round-cornered box to tick something off, big enough for a thumb. */
export function CheckBox({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  /** What it ticks off, for screen readers: "Mark Problem set 5 as done". */
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className="phone-check"
      onClick={(event) => {
        event.stopPropagation();
        haptic("light");
        onChange();
      }}
    >
      {checked && <Check aria-hidden />}
    </button>
  );
}

export interface Chip<Id extends string> {
  id: Id;
  label: string;
  /** A color dot before the label, such as a course's. */
  dot?: string;
}

/** A row of filter chips that scrolls sideways: one is chosen at a time. */
export function Chips<Id extends string>({
  chips,
  chosen,
  onChoose,
  label,
}: {
  chips: Chip<Id>[];
  chosen: Id;
  onChoose: (id: Id) => void;
  /** What the chips filter, for screen readers: "Courses". */
  label: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  // The chosen chip in view, also when it is far along the row.
  useEffect(() => {
    const list = row.current;
    const on = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !on || list.scrollWidth <= list.clientWidth) return;
    const left = on.offsetLeft - list.offsetLeft;
    if (
      left < list.scrollLeft ||
      left + on.offsetWidth > list.scrollLeft + list.clientWidth
    )
      list.scrollLeft = left - 20;
  }, [chosen]);
  return (
    <div ref={row} className="phone-chips" role="group" aria-label={label}>
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          className="phone-chip"
          aria-pressed={chip.id === chosen}
          onClick={() => {
            if (chip.id !== chosen) haptic("select");
            onChoose(chip.id);
          }}
        >
          {chip.dot && (
            <span className="phone-dot" style={{ background: chip.dot }} aria-hidden />
          )}
          {chip.label}
        </button>
      ))}
    </div>
  );
}

/** A row of two to four choices, one chosen: the phone's segmented control. */
export function Segmented<Id extends string>({
  options,
  chosen,
  onChoose,
  label,
}: {
  options: Array<{ id: Id; label: string }>;
  chosen: Id;
  onChoose: (id: Id) => void;
  /** What it chooses, for screen readers: "Kind". */
  label: string;
}) {
  return (
    <div className="phone-segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={option.id === chosen}
          onClick={() => {
            if (option.id !== chosen) haptic("select");
            onChoose(option.id);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A form field on the phone: its label over it. */
export function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={className ? `phone-field ${className}` : "phone-field"}>
      <span className="phone-field-label">{label}</span>
      {children}
    </label>
  );
}

/** An on/off switch, as on the phone's settings screens. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** What it turns on, for screen readers: "Send over mobile data". */
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="phone-switch"
      onClick={() => {
        haptic("select");
        onChange(!checked);
      }}
    />
  );
}
