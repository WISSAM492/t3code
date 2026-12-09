import type { TimestampFormat } from "@t3tools/contracts/settings";
import { msg } from "gt-react";

import type { MessageResolver } from "~/i18n/messages";
import { resolveHour12 } from "../timestampFormat";

const DAY_MS = 86_400_000;

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function daysAgo(date: Date, now: Date): number {
  return Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
}

function timeOfDay(date: Date, timestampFormat: TimestampFormat): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: resolveHour12(timestampFormat),
  }).format(date);
}

/** A message's own time, revealed by swiping the chat sideways. */
export function formatBotMessageTime(date: Date, timestampFormat: TimestampFormat): string {
  return timeOfDay(date, timestampFormat);
}

/** A list row's stamp: the time today, "Yesterday", then a short date. */
export function formatBotListTime(
  iso: string,
  timestampFormat: TimestampFormat,
  resolve: MessageResolver,
  now: Date = new Date(),
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const days = daysAgo(date, now);
  if (days <= 0) return timeOfDay(date, timestampFormat);
  if (days === 1) return resolve(msg({ context: "relative day in a chat list" })`Yesterday`);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  }).format(date);
}

/** A divider in the chat: the weekday within the week, a date before that. */
export function formatBotDividerTime(
  date: Date,
  timestampFormat: TimestampFormat,
  resolve: MessageResolver,
  now: Date = new Date(),
): string {
  const time = timeOfDay(date, timestampFormat);
  const days = daysAgo(date, now);
  if (days <= 0) return resolve(msg`Today ${{ time }}`);
  if (days === 1) return resolve(msg`Yesterday ${{ time }}`);
  const day = new Intl.DateTimeFormat(
    undefined,
    days < 7
      ? { weekday: "long" }
      : {
          month: "short",
          day: "numeric",
          ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
        },
  ).format(date);
  return `${day} ${time}`;
}
