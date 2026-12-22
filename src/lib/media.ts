/** How long an audio or video file is, as the browser reads it; null when it can't. */
export function durationOf(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const media = document.createElement(
      file.type.startsWith("video/") ? "video" : "audio",
    );
    const done = (seconds: number | null) => {
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    media.preload = "metadata";
    media.onloadedmetadata = () =>
      done(
        Number.isFinite(media.duration) && media.duration > 0 ? media.duration : null,
      );
    media.onerror = () => done(null);
    media.src = url;
  });
}
