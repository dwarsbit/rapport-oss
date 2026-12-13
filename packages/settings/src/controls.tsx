import { t } from "@scholarkit/i18n";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "./icons";

/** An on/off switch. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  title,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The row's label, for screen readers. */
  label?: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="sk-settings-switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Why an option is off, or what it does. */
  title?: string;
}

/** Two to four choices side by side, one picked. The arrow keys move the choice. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** The row's label, for screen readers. */
  label?: string;
}) {
  const group = useRef<HTMLDivElement>(null);
  const enabled = options.filter((option) => !option.disabled);

  const onKeyDown = (event: KeyboardEvent) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0 || enabled.length === 0) return;
    event.preventDefault();
    const at = enabled.findIndex((option) => option.value === value);
    const next = enabled[(at + step + enabled.length) % enabled.length];
    if (!next) return;
    onChange(next.value);
    group.current
      ?.querySelector<HTMLButtonElement>(`[data-value="${CSS.escape(next.value)}"]`)
      ?.focus();
  };

  return (
    <div
      ref={group}
      role="radiogroup"
      aria-label={label}
      className="sk-settings-segmented"
      onKeyDown={onKeyDown}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          data-value={option.value}
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          disabled={option.disabled}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

export type ThemeChoice = "light" | "dark" | "system";

/** Light, Dark and System, each drawn as a small window. */
export function ThemeTiles({
  value,
  onChange,
}: {
  value: ThemeChoice;
  onChange: (value: ThemeChoice) => void;
}) {
  const tiles: { value: ThemeChoice; label: string; icon: ReactNode }[] = [
    { value: "light", label: t("Light"), icon: <SunIcon /> },
    { value: "dark", label: t("Dark"), icon: <MoonIcon /> },
    { value: "system", label: t("System"), icon: <MonitorIcon /> },
  ];
  return (
    <div role="radiogroup" aria-label={t("Theme")} className="sk-settings-tiles">
      {tiles.map((tile) => (
        <button
          key={tile.value}
          type="button"
          role="radio"
          aria-checked={tile.value === value}
          className="sk-settings-tile"
          onClick={() => onChange(tile.value)}
        >
          <span className="sk-settings-tile-preview" aria-hidden>
            {tile.value !== "dark" && <i data-shade="light" />}
            {tile.value !== "light" && <i data-shade="dark" />}
          </span>
          <span className="sk-settings-tile-label">
            {tile.icon}
            {tile.label}
          </span>
        </button>
      ))}
    </div>
  );
}
