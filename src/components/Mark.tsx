// Rapport's mark: the apps' tile and page with a sound wave, in the slate blue of the theme. The
// same drawing as public/favicon.svg.
export function Mark(props: { className?: string }) {
  return (
    <svg viewBox="100 100 824 824" aria-hidden className={props.className}>
      <rect x="100" y="100" width="824" height="824" rx="185.4" fill="var(--brand)" />
      <rect
        x="256.56"
        y="256.56"
        width="510.88"
        height="510.88"
        rx="85.828"
        fill="var(--primary-foreground)"
      />
      <path
        d="M402 472 L402 552 M457 412 L457 612 M512 362 L512 662 M567 432 L567 592 M622 482 L622 542"
        stroke="var(--brand)"
        strokeWidth="40"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/** The wave before a recording's name. */
export function WaveIcon(props: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={props.className}>
      <path
        d="M2 7v2M4.5 5v6M7 3v10M9.5 5.5v5M12 4v8M14.5 6.5v3"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
