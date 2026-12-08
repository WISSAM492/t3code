import type { ProjectBot } from "@t3tools/contracts";
import { useEffect, useId, useRef } from "react";

import { cn } from "~/lib/utils";

import {
  BLOUB_VIEWBOX_HALF,
  renderBloubFrame,
  staticBloubFrame,
  type BloubExpressionId,
} from "./bloubGeometry";
import { accentFor, botAccentColor, botAvatarShape } from "./botModel";

const BLINK_DURATION_MS = 180;
const BLINK_MIN_DELAY_MS = 4_200;
const BLINK_JITTER_MS = 3_800;
const SETTLE_DURATION_MS = 260;

/**
 * Expressive bot mascot rendered with 3D spherical eye projection and true cutout masking,
 * adapted from `jeremy-prt/bloub` (MIT License, Copyright (c) 2026 Jérémy Perret).
 */
export function BotAvatar({
  bot,
  size = 40,
  className,
  svgClassName,
  badge,
  expression = "idle",
  interactive = false,
}: {
  readonly bot: Pick<ProjectBot, "avatar"> | null | undefined;
  readonly size?: number;
  readonly className?: string;
  readonly svgClassName?: string;
  /** Drawn at the bottom right, such as the main bot's star. */
  readonly badge?: React.ReactNode;
  readonly expression?: BloubExpressionId;
  /** Enables occasional blinking and hover gaze tracking on hero/header/profile avatars. */
  readonly interactive?: boolean;
}) {
  const shape = botAvatarShape(bot);
  const color = botAccentColor(bot);
  const accent = accentFor(color);
  const frame = staticBloubFrame(shape, expression);
  const maskId = useId();
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const leftEyeRef = useRef<SVGPathElement | null>(null);
  const rightEyeRef = useRef<SVGPathElement | null>(null);

  const bodyFill = color === "white" ? "var(--bots-white-bot-fill)" : accent.fill;
  const eyeFill = color === "white" ? "var(--bots-white-bot-eye)" : "var(--bots-colored-bot-eye)";

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- attaches pointermove/pointerleave listeners and a discrete blink timer to the mounted SVG eye paths
  useEffect(() => {
    if (!interactive) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const target = containerRef.current?.closest("a, button") ?? containerRef.current;
    let blinkTimeout: number | undefined;
    let rafId: number | undefined;
    let currentYaw = 0;
    let currentPitch = 0;
    let blinkProgress = 0;

    const paint = () => {
      const next = renderBloubFrame({
        shape,
        expression,
        gazeDelta: { yaw: currentYaw, pitch: currentPitch },
        blink: blinkProgress,
      });
      leftEyeRef.current?.setAttribute("d", next.eyes[0].d);
      leftEyeRef.current?.setAttribute("transform", next.eyes[0].matrix);
      rightEyeRef.current?.setAttribute("d", next.eyes[1].d);
      rightEyeRef.current?.setAttribute("transform", next.eyes[1].matrix);
    };

    const stopRaf = () => {
      if (rafId !== undefined) {
        window.cancelAnimationFrame(rafId);
        rafId = undefined;
      }
    };

    const runBlink = () => {
      if (document.hidden) {
        scheduleBlink();
        return;
      }
      stopRaf();
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / BLINK_DURATION_MS);
        blinkProgress = Math.sin(progress * Math.PI);
        paint();
        if (progress < 1) {
          rafId = window.requestAnimationFrame(step);
        } else {
          blinkProgress = 0;
          rafId = undefined;
          scheduleBlink();
        }
      };
      rafId = window.requestAnimationFrame(step);
    };

    const scheduleBlink = () => {
      const delay = BLINK_MIN_DELAY_MS + Math.random() * BLINK_JITTER_MS;
      blinkTimeout = window.setTimeout(runBlink, delay);
    };

    const onPointerMove = (event: Event) => {
      const pointer = event as PointerEvent;
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect === undefined || rect.width === 0 || rect.height === 0) return;
      const nx = Math.max(
        -1,
        Math.min(1, (pointer.clientX - (rect.left + rect.width / 2)) / (rect.width * 1.4)),
      );
      const ny = Math.max(
        -1,
        Math.min(1, (pointer.clientY - (rect.top + rect.height / 2)) / (rect.height * 1.4)),
      );
      currentYaw = nx * 16;
      currentPitch = -ny * 12;
      paint();
    };

    const onPointerLeave = () => {
      const startYaw = currentYaw;
      const startPitch = currentPitch;
      if (Math.abs(startYaw) < 0.1 && Math.abs(startPitch) < 0.1) return;
      stopRaf();
      const start = performance.now();
      const settle = (now: number) => {
        const t = Math.min(1, (now - start) / SETTLE_DURATION_MS);
        const ease = 1 - (1 - t) ** 3;
        currentYaw = startYaw * (1 - ease);
        currentPitch = startPitch * (1 - ease);
        paint();
        if (t < 1) {
          rafId = window.requestAnimationFrame(settle);
        } else {
          currentYaw = 0;
          currentPitch = 0;
          rafId = undefined;
        }
      };
      rafId = window.requestAnimationFrame(settle);
    };

    scheduleBlink();
    target?.addEventListener("pointermove", onPointerMove);
    target?.addEventListener("pointerleave", onPointerLeave);

    return () => {
      if (blinkTimeout !== undefined) window.clearTimeout(blinkTimeout);
      stopRaf();
      target?.removeEventListener("pointermove", onPointerMove);
      target?.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [interactive, shape, expression]);

  const vb = BLOUB_VIEWBOX_HALF;

  return (
    <span
      ref={containerRef}
      aria-hidden
      className={cn(
        "relative inline-flex shrink-0",
        interactive && "bots-mascot-interactive",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`${-vb} ${-vb} ${vb * 2} ${vb * 2}`}
        width={size}
        height={size}
        className={cn(
          "overflow-visible",
          interactive && (expression === "thinking" ? "bots-mascot-thinking" : "bots-mascot-float"),
          svgClassName,
        )}
      >
        <defs>
          <mask
            id={maskId}
            maskUnits="userSpaceOnUse"
            x={-vb}
            y={-vb}
            width={vb * 2}
            height={vb * 2}
          >
            <path d={frame.bodyPath} className="fill-white" />
            <path
              ref={leftEyeRef}
              d={frame.eyes[0].d}
              transform={frame.eyes[0].matrix}
              className="fill-black"
            />
            <path
              ref={rightEyeRef}
              d={frame.eyes[1].d}
              transform={frame.eyes[1].matrix}
              className="fill-black"
            />
          </mask>
        </defs>
        <path d={frame.bodyPath} fill={eyeFill} />
        <g mask={`url(#${maskId})`}>
          <rect x={-vb} y={-vb} width={vb * 2} height={vb * 2} fill={bodyFill} />
        </g>
      </svg>
      {badge}
    </span>
  );
}

export function MainBotBadge({ size }: { readonly size: number }) {
  return (
    <span
      className="bots-main-badge absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.55} height={size * 0.55} aria-hidden>
        <path
          fill="currentColor"
          d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"
        />
      </svg>
    </span>
  );
}
