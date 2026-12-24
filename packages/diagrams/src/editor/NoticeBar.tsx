import { t } from "@scholarkit/i18n";
import { X } from "lucide-react";
import { useEffect } from "react";
import type { Notice } from "./store";
import { IconButton } from "./Tools";

const SHOWN_MS = 10_000;

function words(notice: Notice): string {
  if (notice.is === "adding") return t("Adding the picture…");
  const { reason, name } = notice;
  if (reason === "full")
    return t("This diagram can’t hold more pictures. Remove one and try again.");
  if (reason === "large")
    return name
      ? t("“{name}” is too large to add. Make it smaller and try again.", { name })
      : t("Some pictures are too large to add. Make them smaller and try again.");
  return name
    ? t("“{name}” couldn’t be read. Save it as PNG or JPEG and try again.", { name })
    : t("Some pictures couldn’t be read. Save them as PNG or JPEG and try again.");
}

/** Says over the sheet how it goes with the pictures someone added. */
export function NoticeBar({
  notice,
  onClose,
}: {
  notice: Notice | null;
  onClose: () => void;
}) {
  const problem = notice?.is === "problem";
  useEffect(() => {
    if (!problem) return;
    const timer = window.setTimeout(onClose, SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [problem, notice, onClose]);
  return (
    <div className="sk-figure-notices" role="status">
      {notice && (
        <div className="sk-figure-float sk-figure-notice">
          <span>{words(notice)}</span>
          {problem && (
            <IconButton label={t("Close")} onClick={onClose}>
              <X />
            </IconButton>
          )}
        </div>
      )}
    </div>
  );
}
