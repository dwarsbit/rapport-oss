import { useEffect, useState } from "react";

/**
 * Whether a calm status line, such as "Saved", has been in view long enough to fade. A line
 * that needs attention never fades, and every new line shows again, so "Saving…", "Saved",
 * then nothing.
 */
export function useFaded(text: string, calm: boolean, after = 2000): boolean {
  const [shown, setShown] = useState({ text, calm });
  const [faded, setFaded] = useState(false);
  if (shown.text !== text || shown.calm !== calm) {
    setShown({ text, calm });
    setFaded(false);
  }
  useEffect(() => {
    if (!calm) return;
    const timer = setTimeout(() => setFaded(true), after);
    return () => clearTimeout(timer);
  }, [text, calm, after]);
  return calm && faded;
}
