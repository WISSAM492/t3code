/**
 * SVG silhouette and 3D spherical eye geometry adapted from `jeremy-prt/bloub`
 * (https://github.com/jeremy-prt/bloub) under the MIT License:
 *
 * MIT License — Copyright (c) 2026 Jérémy Perret
 *
 * Pure analytic radial profiles (64-sample Catmull-Rom closed curves) and
 * tangent-plane spherical eye projection measured from the reference bot avatar.
 */
import type { BotAvatarShape } from "@t3tools/contracts";

const TAU = Math.PI * 2;
const PROFILE_SAMPLES = 64;
const ANGLES = Array.from(
  { length: PROFILE_SAMPLES },
  (_, index) => (index / PROFILE_SAMPLES) * TAU,
);
const COS = ANGLES.map(Math.cos);
const SIN = ANGLES.map(Math.sin);

const BLOUB_RADIUS = 100;
export const BLOUB_VIEWBOX_HALF = 116;

export interface BloubGaze {
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
}

export interface BloubEyeConfig {
  readonly w: number;
  readonly h: number;
  readonly tilt: number;
  readonly open: number;
}

export type BloubExpressionId = "idle" | "thinking" | "happy" | "curious" | "wink" | "sleep";

export interface BloubRenderedEye {
  readonly d: string;
  readonly matrix: string;
}

export interface BloubFrame {
  readonly bodyPath: string;
  readonly eyes: readonly [BloubRenderedEye, BloubRenderedEye];
}

interface Point {
  readonly x: number;
  readonly y: number;
}

type Vec3 = readonly [number, number, number];

// Measured rest proportions from jeremy-prt/bloub (in fractions of body radius / degrees).
const EYE_SPLIT = 15.46;
const EYE_W = 0.186;
const EYE_H = 0.412;
const REST_GAZE: BloubGaze = { yaw: 28.49, pitch: 28.62, roll: -13 };

const r2 = (value: number) => Math.round(value * 100) / 100;
const deg = (degrees: number) => (degrees * Math.PI) / 180;

function normalize(radii: ReadonlyArray<number>, max = 1): ReadonlyArray<number> {
  const peak = Math.max(...radii);
  if (peak <= 0) return radii;
  const factor = max / peak;
  return radii.map((radius) => radius * factor);
}

function closedPath(points: ReadonlyArray<Point>, tension = 1 / 6): string {
  const count = points.length;
  if (count < 3) return "";
  const first = points[0]!;
  let d = `M${r2(first.x)} ${r2(first.y)}`;
  for (let index = 0; index < count; index += 1) {
    const p0 = points[(index - 1 + count) % count]!;
    const p1 = points[index]!;
    const p2 = points[(index + 1) % count]!;
    const p3 = points[(index + 2) % count]!;
    const c1x = p1.x + (p2.x - p0.x) * tension;
    const c1y = p1.y + (p2.y - p0.y) * tension;
    const c2x = p2.x - (p3.x - p1.x) * tension;
    const c2y = p2.y - (p3.y - p1.y) * tension;
    d += `C${r2(c1x)} ${r2(c1y)} ${r2(c2x)} ${r2(c2y)} ${r2(p2.x)} ${r2(p2.y)}`;
  }
  return `${d}Z`;
}

function profileToPath(radii: ReadonlyArray<number>, rotationDeg = 0): string {
  const rot = deg(rotationDeg);
  const cosRot = Math.cos(rot);
  const sinRot = Math.sin(rot);
  const points: Array<Point> = [];
  for (let index = 0; index < PROFILE_SAMPLES; index += 1) {
    const radius = radii[index] ?? 1;
    const x = radius * (COS[index] ?? 0);
    const y = radius * (SIN[index] ?? 0);
    points.push({
      x: (x * cosRot - y * sinRot) * BLOUB_RADIUS,
      y: (x * sinRot + y * cosRot) * BLOUB_RADIUS,
    });
  }
  return closedPath(points);
}

function profileFromPolygon(poly: ReadonlyArray<Point>, cx: number, cy: number): Array<number> {
  const radii = new Array<number>(PROFILE_SAMPLES).fill(0);
  const count = poly.length;
  for (let sample = 0; sample < PROFILE_SAMPLES; sample += 1) {
    const dx = COS[sample] ?? 0;
    const dy = SIN[sample] ?? 0;
    let best = 0;
    for (let index = 0; index < count; index += 1) {
      const a = poly[index]!;
      const b = poly[(index + 1) % count]!;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const denominator = dx * ey - dy * ex;
      if (Math.abs(denominator) < 1e-9) continue;
      const px = a.x - cx;
      const py = a.y - cy;
      const t = (px * ey - py * ex) / denominator;
      const u = (px * dy - py * dx) / denominator;
      if (t > best && u >= 0 && u <= 1) best = t;
    }
    radii[sample] = best;
  }
  return radii;
}

function hullOfCircles(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2Value: number,
  steps = 96,
): Array<Point> {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1e-6;
  const base = Math.atan2(dy, dx);
  const spread = Math.acos(Math.max(-1, Math.min(1, (r1 - r2Value) / dist)));
  const points: Array<Point> = [];
  for (let index = 0; index <= steps / 2; index += 1) {
    const angle = base + spread + ((TAU - 2 * spread) * index) / (steps / 2);
    points.push({ x: x1 + Math.cos(angle) * r1, y: y1 + Math.sin(angle) * r1 });
  }
  for (let index = 0; index <= steps / 2; index += 1) {
    const angle = base - spread + (2 * spread * index) / (steps / 2);
    points.push({ x: x2 + Math.cos(angle) * r2Value, y: y2 + Math.sin(angle) * r2Value });
  }
  return points;
}

function superellipseProfile(exponent: number): Array<number> {
  return ANGLES.map((_, index) => {
    const cosTerm = Math.abs(COS[index] ?? 0) ** exponent;
    const sinTerm = Math.abs(SIN[index] ?? 0) ** exponent;
    return (cosTerm + sinTerm) ** (-1 / exponent);
  });
}

function unionOfCirclesProfile(
  circles: ReadonlyArray<{ readonly x: number; readonly y: number; readonly r: number }>,
): Array<number> {
  const output = new Array<number>(PROFILE_SAMPLES).fill(0);
  for (let index = 0; index < PROFILE_SAMPLES; index += 1) {
    const dx = COS[index] ?? 0;
    const dy = SIN[index] ?? 0;
    let best = 0;
    for (const circle of circles) {
      const b = dx * circle.x + dy * circle.y;
      const discriminant =
        b * b - (circle.x * circle.x + circle.y * circle.y - circle.r * circle.r);
      if (discriminant < 0) continue;
      const t = b + Math.sqrt(discriminant);
      if (t > best) best = t;
    }
    output[index] = best;
  }
  return output;
}

interface ShapePreset {
  readonly bodyPath: string;
  readonly restGaze: BloubGaze;
  readonly eyeOffsetX: number;
  readonly eyeOffsetY: number;
  readonly gazeScale: number;
}

const SHAPE_PRESETS: Record<BotAvatarShape, ShapePreset> = {
  // Exact bloub `cercle` silhouette and measured rest gaze.
  blob: {
    bodyPath: profileToPath(new Array<number>(PROFILE_SAMPLES).fill(1)),
    restGaze: REST_GAZE,
    eyeOffsetX: 0,
    eyeOffsetY: 0,
    gazeScale: 1,
  },
  // Smooth 6-lobed organic splash matching the Grok Bot star mascot.
  star: {
    bodyPath: profileToPath(
      normalize(
        ANGLES.map(
          (angle) => 0.89 + 0.16 * Math.cos(6 * (angle + 0.16)) + 0.02 * Math.cos(3 * angle),
        ),
        1.05,
      ),
    ),
    restGaze: { yaw: 12, pitch: 8, roll: -13 },
    eyeOffsetX: 0,
    eyeOffsetY: 2,
    gazeScale: 0.72,
  },
  // Exact bloub `nuage` (union of 5 circles).
  cloud: {
    bodyPath: profileToPath(
      normalize(
        unionOfCirclesProfile([
          { x: -0.44, y: 0.2, r: 0.54 },
          { x: 0.46, y: 0.2, r: 0.5 },
          { x: 0.02, y: 0.3, r: 0.6 },
          { x: -0.24, y: -0.3, r: 0.48 },
          { x: 0.3, y: -0.24, r: 0.44 },
        ]),
        1.04,
      ),
    ),
    restGaze: { yaw: 12, pitch: 8, roll: -12 },
    eyeOffsetX: 2,
    eyeOffsetY: 10,
    gazeScale: 0.75,
  },
  // Harmonic pebble derived from bloub `galet`.
  pebble: {
    bodyPath: profileToPath(
      normalize(
        ANGLES.map(
          (angle) => 1 + 0.13 * Math.cos(2 * (angle + 0.35)) + 0.035 * Math.cos(3 * angle + 2.1),
        ),
        1.04,
      ),
    ),
    restGaze: { yaw: 16, pitch: 12, roll: -14 },
    eyeOffsetX: 0,
    eyeOffsetY: 2,
    gazeScale: 0.8,
  },
  // Exact bloub `squircle` superellipse with gentle tilt.
  squircle: {
    bodyPath: profileToPath(normalize(superellipseProfile(4.2), 1.1), -10),
    restGaze: { yaw: 16, pitch: 12, roll: -14 },
    eyeOffsetX: 0,
    eyeOffsetY: 2,
    gazeScale: 0.82,
  },
  // Exact bloub `goutte` convex hull teardrop.
  drop: {
    bodyPath: profileToPath(
      normalize(profileFromPolygon(hullOfCircles(0, 0.28, 0.66, 0, -0.96, 0.05), 0, 0), 1.04),
    ),
    restGaze: { yaw: 10, pitch: 0, roll: -10 },
    eyeOffsetX: 0,
    eyeOffsetY: 24,
    gazeScale: 0.68,
  },
};

interface ExpressionPreset {
  readonly gazeDelta: BloubGaze;
  readonly split: number;
  readonly eyes: readonly [BloubEyeConfig, BloubEyeConfig];
}

const eye = (w: number, h: number, tilt = 0, open = 1): BloubEyeConfig => ({ w, h, tilt, open });

const EXPRESSION_PRESETS: Record<BloubExpressionId, ExpressionPreset> = {
  idle: {
    gazeDelta: { yaw: 0, pitch: 0, roll: 0 },
    split: EYE_SPLIT,
    eyes: [eye(EYE_W, EYE_H), eye(EYE_W, EYE_H)],
  },
  thinking: {
    gazeDelta: { yaw: 10, pitch: 12, roll: -6 },
    split: 16,
    eyes: [eye(0.2, 0.42), eye(0.2, 0.36)],
  },
  happy: {
    gazeDelta: { yaw: -6, pitch: 4, roll: 2 },
    split: 17,
    eyes: [eye(0.26, 0.17, 14), eye(0.26, 0.17, -14)],
  },
  curious: {
    gazeDelta: { yaw: 8, pitch: -8, roll: -10 },
    split: 16.5,
    eyes: [eye(0.23, 0.45, -6), eye(0.19, 0.37, -6)],
  },
  wink: {
    gazeDelta: { yaw: 4, pitch: 2, roll: -4 },
    split: EYE_SPLIT,
    eyes: [eye(EYE_W, EYE_H), eye(0.24, 0.41, 0, 0.16)],
  },
  sleep: {
    gazeDelta: { yaw: -8, pitch: -12, roll: 4 },
    split: 16,
    eyes: [eye(0.21, 0.4, 0, 0.32), eye(0.21, 0.4, 0, 0.32)],
  },
};

function capsulePath(width: number, height: number): string {
  const halfWidth = Math.max(width, 0.01) / 2;
  const halfHeight = Math.max(height, 0.01) / 2;
  const radius = Math.min(halfWidth, halfHeight);
  return (
    `M${r2(-halfWidth)} ${r2(-halfHeight + radius)}` +
    `A${r2(radius)} ${r2(radius)} 0 0 1 ${r2(-halfWidth + radius)} ${r2(-halfHeight)}` +
    `L${r2(halfWidth - radius)} ${r2(-halfHeight)}` +
    `A${r2(radius)} ${r2(radius)} 0 0 1 ${r2(halfWidth)} ${r2(-halfHeight + radius)}` +
    `L${r2(halfWidth)} ${r2(halfHeight - radius)}` +
    `A${r2(radius)} ${r2(radius)} 0 0 1 ${r2(halfWidth - radius)} ${r2(halfHeight)}` +
    `L${r2(-halfWidth + radius)} ${r2(halfHeight)}` +
    `A${r2(radius)} ${r2(radius)} 0 0 1 ${r2(-halfWidth)} ${r2(halfHeight - radius)}Z`
  );
}

function spin(u: Vec3, v: Vec3, angle: number): readonly [Vec3, Vec3] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [
    [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s],
    [v[0] * c - u[0] * s, v[1] * c - u[1] * s, v[2] * c - u[2] * s],
  ];
}

function projectEye(
  gaze: BloubGaze,
  side: -1 | 1,
  split: number,
  config: BloubEyeConfig,
  blinkClosure: number,
  offsetX: number,
  offsetY: number,
): BloubRenderedEye {
  let forward: Vec3 = [0, 0, 1];
  let right: Vec3 = [1, 0, 0];
  let down: Vec3 = [0, 1, 0];

  [forward, right] = spin(forward, right, deg(gaze.yaw));
  [down, forward] = spin(down, forward, deg(gaze.pitch));
  [right, down] = spin(right, down, deg(gaze.roll));

  const [eyeForward, eyeRight] = spin(forward, right, deg(split * side));
  const tiltRad = deg(config.tilt);
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);
  const a = eyeRight[0] * cosTilt + down[0] * sinTilt;
  const b = eyeRight[1] * cosTilt + down[1] * sinTilt;
  const c = down[0] * cosTilt - eyeRight[0] * sinTilt;
  const d = down[1] * cosTilt - eyeRight[1] * sinTilt;

  const openFactor = Math.max(0.08, config.open * (1 - 0.9 * blinkClosure));
  const eyeWidth = config.w * BLOUB_RADIUS;
  const eyeHeight = config.h * openFactor * BLOUB_RADIUS;
  const tx = eyeForward[0] * BLOUB_RADIUS + offsetX;
  const ty = eyeForward[1] * BLOUB_RADIUS + offsetY;

  return {
    d: capsulePath(eyeWidth, eyeHeight),
    matrix: `matrix(${r2(a)} ${r2(b)} ${r2(c)} ${r2(d)} ${r2(tx)} ${r2(ty)})`,
  };
}

/** Computes a single bloub mascot frame for a shape, expression, and optional gaze/blink delta. */
export function renderBloubFrame(input: {
  readonly shape: BotAvatarShape;
  readonly expression?: BloubExpressionId;
  readonly gazeDelta?: { readonly yaw: number; readonly pitch: number };
  readonly blink?: number;
}): BloubFrame {
  const preset = SHAPE_PRESETS[input.shape];
  const expression = EXPRESSION_PRESETS[input.expression ?? "idle"];
  const deltaYaw = input.gazeDelta?.yaw ?? 0;
  const deltaPitch = input.gazeDelta?.pitch ?? 0;
  const blink = Math.max(0, Math.min(1, input.blink ?? 0));

  const gaze: BloubGaze = {
    yaw: preset.restGaze.yaw + (expression.gazeDelta.yaw + deltaYaw) * preset.gazeScale,
    pitch: preset.restGaze.pitch + (expression.gazeDelta.pitch + deltaPitch) * preset.gazeScale,
    roll: preset.restGaze.roll + expression.gazeDelta.roll,
  };

  return {
    bodyPath: preset.bodyPath,
    eyes: [
      projectEye(
        gaze,
        -1,
        expression.split,
        expression.eyes[0],
        blink,
        preset.eyeOffsetX,
        preset.eyeOffsetY,
      ),
      projectEye(
        gaze,
        1,
        expression.split,
        expression.eyes[1],
        blink,
        preset.eyeOffsetX,
        preset.eyeOffsetY,
      ),
    ],
  };
}

// Precomputed rest frames so static list rows and small icons do zero geometry work on render.
const STATIC_FRAMES = new Map<string, BloubFrame>();

export function staticBloubFrame(
  shape: BotAvatarShape,
  expression: BloubExpressionId = "idle",
): BloubFrame {
  const key = `${shape}:${expression}`;
  const cached = STATIC_FRAMES.get(key);
  if (cached !== undefined) return cached;
  const frame = renderBloubFrame({ shape, expression });
  STATIC_FRAMES.set(key, frame);
  return frame;
}
