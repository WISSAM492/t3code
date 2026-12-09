import { useGT } from "gt-react";
import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { BotNotice } from "./botModel";

const URL_PATTERN = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g;

/** Plain text with its web addresses made tappable; provider errors often carry a fix link. */
function withLinks(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <a
        key={start}
        href={match[0]}
        target="_blank"
        rel="noreferrer"
        className="break-all underline decoration-current/40 underline-offset-2"
      >
        {match[0]}
      </a>,
    );
    last = start + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** A provider failure or system alert in the chat, styled by how serious it is. */
export function BotNoticeRow({ notice }: { readonly notice: BotNotice }) {
  const gt = useGT();
  const tone = notice.type === "error" ? "error" : (notice.level ?? "info");
  const title =
    notice.type !== "error"
      ? null
      : notice.failure.class === "usage_limit"
        ? gt`Usage limit reached`
        : notice.title?.trim() || gt`Provider error`;
  const detail = notice.type === "error" ? notice.failure.message : notice.message;
  const Icon =
    tone === "error" ? CircleAlertIcon : tone === "warning" ? TriangleAlertIcon : InfoIcon;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      data-tone={tone}
      className="bots-notice flex w-full max-w-xl gap-3 self-center rounded-2xl px-4 py-3"
    >
      <Icon className="bots-notice-icon mt-0.5 size-4.5 shrink-0" />
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        {title !== null ? <p className="bots-notice-title font-semibold">{title}</p> : null}
        <p className="text-bots-text/85 wrap-anywhere [unicode-bidi:plaintext]" dir="auto">
          {withLinks(detail)}
        </p>
      </div>
    </div>
  );
}
