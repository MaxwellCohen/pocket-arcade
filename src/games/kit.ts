/**
 * Pocket Arcade design kit: the one visual language every game uses.
 * All functions draw in the caller's current transform (usually the game's
 * logical playfield), so pass sizes in those units.
 */

import { play } from "./sound";

export interface Theme {
  /** Game accent, from the registry gradient. */
  a: string;
  b: string;
}

export const FONT = 'ui-rounded, "SF Pro Rounded", system-ui, -apple-system, sans-serif';

/** Bad news: what is drawn in it also sounds bad (see `cue`). */
const BAD = "#ff4d6d";

/** Shared palette. Use these instead of ad-hoc colors for UI. */
export const C = {
  bg: "#0d0f1a",
  bgDeep: "#080a14",
  panel: "#1a1e36",
  panelHi: "#262b48",
  line: "#ffffff1c",
  ink: "#f4f5ff",
  muted: "#a9adc8",
  dim: "#6b7093",
  good: "#39ff88",
  bad: BAD,
  warn: "#ffd84d",
  info: "#3defff",
  gold: "#ffc94d",
  violet: "#8f7bff",
  /** Text and symbols on bright surfaces. */
  night: "#120d2e",
  /** Neutral block: an idle key, an unlit lamp. */
  slate: "#2f3672",
  pink: "#ff5fd2",
} as const;

export const TAU = Math.PI * 2;
export const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Text ----------

export function font(ctx: CanvasRenderingContext2D, size: number, weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

export interface TextOpts {
  align?: CanvasTextAlign;
  weight?: number;
  /** Soft glow in this color (uses shadowBlur once; fine for a few labels). */
  glow?: string;
  /** Dark outline, so text stays readable over busy art. */
  outline?: boolean;
  alpha?: number;
}

export function text(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  size: number,
  color: string | CanvasGradient = C.ink,
  o: TextOpts = {},
) {
  font(ctx, size, o.weight ?? 800);
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  if (o.glow) {
    ctx.shadowColor = o.glow;
    ctx.shadowBlur = size * 0.6;
  }
  if (o.outline) {
    ctx.lineJoin = "round";
    ctx.lineWidth = size * 0.24;
    ctx.strokeStyle = "#0a0b20d9";
    ctx.strokeText(str, x, y);
    ctx.shadowBlur = 0;
  }
  ctx.fillText(str, x, y);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
}

/** Horizontal accent gradient across [x0, x1]. */
export function accent(ctx: CanvasRenderingContext2D, theme: Theme, x0: number, x1: number) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, theme.a);
  g.addColorStop(1, theme.b);
  return g;
}

// ---------- Color ----------

const shades = new Map<string, string>();

const channels = (hex: string) => {
  const full = hex.length < 6 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};

/** Mix a hex color toward white (k > 0) or toward night indigo (k < 0). Drops any alpha. */
export function shade(hex: string, k: number) {
  const key = hex + k;
  let out = shades.get(key);
  if (!out) {
    const end = k > 0 ? [255, 255, 255] : [16, 10, 48];
    out = "#" + channels(hex).map((v, i) => Math.round(v + (end[i] - v) * Math.abs(k)).toString(16).padStart(2, "0")).join("");
    if (shades.size > 600) shades.clear();
    shades.set(key, out);
  }
  return out;
}

/** Hex color from hue (degrees), saturation and lightness (0..100), for shade() and the materials. */
export function hsl(h: number, s: number, l: number) {
  const a = (s / 100) * Math.min(l, 100 - l) / 100;
  return "#" + [0, 8, 4].map((n) => {
    const k = (((n + h / 30) % 12) + 12) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  }).join("");
}

const hues = new Map<string, number>();

function hue(hex: string) {
  let out = hues.get(hex);
  if (out === undefined) {
    const [r, g, b] = channels(hex);
    const top = Math.max(r, g, b), d = top - Math.min(r, g, b) || 1;
    out = 60 * (top === r ? (g - b) / d : top === g ? 2 + (b - r) / d : 4 + (r - g) / d);
    hues.set(hex, out);
  }
  return out;
}

/** Rotate hue `from` a fraction k of the short way round toward `to`. */
const toward = (from: number, to: number, k: number) => from + ((((to - from) % 360) + 540) % 360 - 180) * k;

const paints = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasGradient>>();

/** Gradients are built once per context and key; draw them at a translated origin. */
function paint(ctx: CanvasRenderingContext2D, key: string, make: () => CanvasGradient) {
  let known = paints.get(ctx);
  if (!known) paints.set(ctx, known = new Map());
  let g = known.get(key);
  if (!g) {
    if (known.size > 500) known.clear();
    known.set(key, g = make());
  }
  return g;
}

function stops(g: CanvasGradient, ...list: [number, string][]) {
  for (const [at, color] of list) g.addColorStop(at, color);
  return g;
}

// ---------- Surfaces ----------

export function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** Standard card/panel: glassy night surface, light top edge, hairline border. */
export function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  o: { r?: number; fill?: string | CanvasGradient; border?: string; alpha?: number } = {},
) {
  const tall = Math.round(h);
  ctx.save();
  ctx.translate(x, y);
  rrect(ctx, 0, 0, w, h, o.r ?? 14);
  ctx.globalAlpha *= o.alpha ?? 0.92;
  ctx.fillStyle = o.fill ?? paint(ctx, "panel" + tall, () =>
    stops(ctx.createLinearGradient(0, 0, 0, tall), [0, "#2b3160"], [1, "#171a3a"]));
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = o.border ?? paint(ctx, "edge" + tall, () =>
    stops(ctx.createLinearGradient(0, 0, 0, tall), [0, "#ffffff40"], [0.6, "#ffffff14"]));
  ctx.stroke();
  ctx.restore();
}

/** The tray a grid sits in: dark, inset, ringed in the game's colors. */
export function board(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: Theme,
  o: { r?: number; border?: string } = {},
) {
  const r = o.r ?? 18;
  rrect(ctx, x - 1, y + 5, w + 2, h, r);
  ctx.fillStyle = "#05061866";
  ctx.fill();
  rrect(ctx, x, y, w, h, r);
  ctx.fillStyle = "#0c0f29";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = o.border ?? accent(ctx, theme, x, x + w);
  ctx.stroke();
}

/** An empty slot in a board: sunk in, with light catching the bottom edge. */
export function well(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 8) {
  rrect(ctx, x, y + 1.5, w, h, r);
  ctx.fillStyle = "#ffffff12";
  ctx.fill();
  rrect(ctx, x, y, w, h, r);
  ctx.fillStyle = "#1a1f45";
  ctx.fill();
  rrect(ctx, x, y + 2, w, h - 2, r);
  ctx.fillStyle = "#202654";
  ctx.fill();
}

/**
 * The candy block every tile, brick, paddle, platform and key is made of: a lit
 * face on a darker lip, with a gloss line. Fills exactly x, y, w, h.
 */
export function block(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  o: { r?: number; lip?: number; gloss?: number } = {},
) {
  const r = Math.min(o.r ?? 8, w / 2, h / 2);
  const lip = o.lip ?? Math.min(5, h * 0.12);
  const face = Math.max(1, Math.round(h - lip));
  rrect(ctx, x, y, w, h, r);
  ctx.fillStyle = shade(color, -0.5);
  ctx.fill();
  ctx.translate(x, y);
  rrect(ctx, 0, 0, w, h - lip, r);
  ctx.fillStyle = paint(ctx, `block${color}${face}`, () =>
    stops(ctx.createLinearGradient(0, 0, 0, face), [0, shade(color, 0.34)], [0.45, color], [1, shade(color, -0.16)]));
  ctx.fill();
  const edge = Math.max(1.5, Math.min(w, h) * 0.07);
  // A shrinking block gets narrower than its own highlight's margins.
  rrect(ctx, r * 0.55 + 1, edge, Math.max(0, w - r * 1.1 - 2), Math.max(1.5, h * 0.13), h);
  ctx.fillStyle = `rgb(255 255 255 / ${o.gloss ?? 0.42})`;
  ctx.fill();
  ctx.translate(-x, -y);
}

// ---------- Round things ----------

/** Soft light around something; `color` is a 6-digit hex. */
export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 0.55) {
  const g = paint(ctx, "glow" + color, () =>
    stops(ctx.createRadialGradient(0, 0, 0, 0, 0, 1), [0, shade(color, 0)], [0.35, shade(color, 0) + "80"], [1, shade(color, 0) + "00"]));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Contact shadow on the ground. */
export function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry = rx * 0.3) {
  ctx.fillStyle = "#05061855";
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

/** Glossy sphere (ellipse with ry): balls, bubbles, bodies, bombs. */
export function ball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, ry = r) {
  if (r <= 0 || ry <= 0) return;
  const g = paint(ctx, "ball" + color, () =>
    stops(ctx.createRadialGradient(-0.32, -0.42, 0.05, 0, 0, 1.05), [0, shade(color, 0.5)], [0.45, color], [1, shade(color, -0.42)]));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, ry);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffffff8c";
  ctx.beginPath();
  ctx.ellipse(-0.34, -0.5, 0.3, 0.17, -0.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Star path, ready to fill or stroke. */
export function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn = 0) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = turn - Math.PI / 2 + i * TAU / 10, d = i % 2 ? r * 0.48 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

/** The one coin. Spins with t; `color` defaults to gold. */
export function coin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number, color: string = C.gold) {
  glow(ctx, x, y, r * 1.9, color, 0.4);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.5 + 0.5 * Math.abs(Math.cos(t * 2.4)), 1);
  ctx.beginPath();
  ctx.arc(0, r * 0.12, r, 0, TAU);
  ctx.fillStyle = shade(color, -0.5);
  ctx.fill();
  ball(ctx, 0, 0, r, color);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, TAU);
  ctx.lineWidth = r * 0.13;
  ctx.strokeStyle = shade(color, -0.28);
  ctx.stroke();
  star(ctx, 0, 0, r * 0.52);
  ctx.fillStyle = shade(color, 0.75);
  ctx.fill();
  ctx.restore();
}

/** Laser bolt centered on x, y, along `angle` (default straight up). */
export function bolt(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, color: string, angle = 0, wide = 4) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha *= 0.35;
  rrect(ctx, -wide, -len / 2 - wide / 2, wide * 2, len + wide, wide);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha /= 0.35;
  rrect(ctx, -wide / 2, -len / 2, wide, len, wide / 2);
  ctx.fill();
  rrect(ctx, -wide / 4, -len / 2 + 1, wide / 2, len * 0.7, wide / 4);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
}

/** The one bomb: dark ball in a red rim, fuse spitting sparks. */
export function bomb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  const spark = 0.5 + 0.5 * Math.sin(t * 15);
  glow(ctx, x, y, r * (1.6 + spark * 0.2), C.bad, 0.6);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.lineCap = "round";
  ctx.lineWidth = 0.17;
  ctx.strokeStyle = "#d9b48c";
  ctx.beginPath();
  ctx.moveTo(0.35, -0.85);
  ctx.quadraticCurveTo(0.5, -1.25, 0.85, -1.2);
  ctx.stroke();
  ball(ctx, 0, 0, 1, "#373a68");
  ctx.lineWidth = 0.12;
  ctx.strokeStyle = C.bad;
  ctx.beginPath();
  ctx.arc(0, 0, 0.96, 0, TAU);
  ctx.stroke();
  star(ctx, 0.88, -1.2, 0.26 + spark * 0.16, t * 5);
  ctx.fillStyle = "#ffd98a";
  ctx.fill();
  ctx.restore();
}

/**
 * The player's ship, nose up, centered on 0, 0 (32 wide, 33 tall plus flame).
 * `skin` picks the hull; `canopy` recolours the cockpit while a power is on.
 */
export function ship(ctx: CanvasRenderingContext2D, skin: number, flame: number, canopy?: string) {
  const [hull, fin, jet, glass] = skin === 1
    ? ["#c3d1e2", "#8ea4be", "#cfe4ff", "#3e5674"]
    : skin === 2 ? ["#f5bd3d", "#a86e14", "#ffd98a", "#7a4f10"] : ["#4fd4ff", "#ff688d", "#ffb95b", "#24408f"];
  glow(ctx, 0, 13 + flame * 0.4, 9 + flame * 0.35, jet, 0.6);
  rrect(ctx, -4, 7, 8, flame, 4);
  ctx.fillStyle = jet;
  ctx.fill();
  rrect(ctx, -2, 7, 4, flame * 0.65, 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  block(ctx, -14, 2, 5, 13, fin, { r: 2.5 });
  block(ctx, 9, 2, 5, 13, fin, { r: 2.5 });
  const half = (side: number) => {
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.quadraticCurveTo(side * 5, -6, side * 16, 13);
    ctx.lineTo(0, 8);
  };
  half(-1);
  ctx.fillStyle = shade(hull, 0.45);
  ctx.fill();
  half(1);
  ctx.fillStyle = shade(hull, -0.12);
  ctx.fill();
  ball(ctx, 0, -2, 3.6, canopy ?? glass, 7);
}

/** Fruit, in catch order: apple, orange, pear, strawberry, grapes. */
export function fruit(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  if (kind === 0) {
    ball(ctx, -0.3, 0.1, 0.68, "#ff3f63", 0.84);
    ball(ctx, 0.3, 0.1, 0.68, "#ff3f63", 0.84);
    ball(ctx, 0, 0.14, 0.74, "#ff3f63", 0.8);
  } else if (kind === 1) {
    ball(ctx, 0, 0.08, 0.9, "#ff9a2e");
  } else if (kind === 2) {
    ball(ctx, 0, -0.22, 0.52, "#a5e34d", 0.64);
    ball(ctx, 0, 0.32, 0.78, "#a5e34d", 0.66);
  } else if (kind === 3) {
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.bezierCurveTo(-0.6, 0.75, -1.15, -0.1, -0.75, -0.5);
    ctx.quadraticCurveTo(0, -0.85, 0.75, -0.5);
    ctx.bezierCurveTo(1.15, -0.1, 0.6, 0.75, 0, 1);
    ctx.fillStyle = paint(ctx, "berry", () =>
      stops(ctx.createRadialGradient(-0.3, -0.35, 0.05, 0, 0, 1.1), [0, "#ff9db0"], [0.4, "#ff4767"], [1, "#a01d4d"]));
    ctx.fill();
    ctx.fillStyle = "#ffe9a0";
    for (const [sx, sy] of [[-0.45, -0.15], [0, -0.25], [0.45, -0.15], [-0.25, 0.2], [0.25, 0.2], [0, 0.55]]) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, 0.055, 0.095, 0, 0, TAU);
      ctx.fill();
    }
  } else {
    for (const [sx, sy] of [[-0.55, -0.3], [0.55, -0.3], [0, -0.35], [-0.3, 0.15], [0.3, 0.15], [0, 0.62]]) ball(ctx, sx, sy, 0.37, "#a06bff");
  }
  ctx.lineCap = "round";
  ctx.lineWidth = 0.13;
  ctx.strokeStyle = "#7a4a35";
  ctx.beginPath();
  ctx.moveTo(0, -0.58);
  ctx.quadraticCurveTo(0.02, -0.85, 0.14, -0.98);
  ctx.stroke();
  ctx.fillStyle = "#4fe07c";
  ctx.beginPath();
  ctx.ellipse(0.4, -0.78, 0.32, 0.15, -0.35, 0, TAU);
  ctx.fill();
  if (kind === 3) {
    ctx.beginPath();
    ctx.ellipse(-0.35, -0.62, 0.32, 0.14, 0.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Filled accent pill (the "primary" look: Tap to start, active states). */
export function pill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string | CanvasGradient,
) {
  rrect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  rrect(ctx, x + h * 0.35, y + h * 0.1, w - h * 0.7, h * 0.2, h);
  ctx.fillStyle = "#ffffff4d";
  ctx.fill();
}

// ---------- Background ----------

/**
 * Shared backdrop: one night sky for the whole arcade. Each game tints it with
 * its own hue, pulled toward indigo so warm themes stay clean instead of brown.
 * Twinkling stars drift down; `level` nudges them so progress reads.
 */
export function backdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  theme: Theme,
  o: { level?: number; pulse?: number; stars?: boolean } = {},
) {
  const key = `${theme.a}${theme.b}${w}x${h}`;
  const reach = Math.max(w, h);
  ctx.fillStyle = paint(ctx, "sky" + key, () => {
    const base = toward(hue(theme.a), 252, 0.74);
    return stops(ctx.createLinearGradient(0, 0, 0, h),
      [0, `hsl(${base} 58% 23%)`], [0.55, `hsl(${base - 6} 60% 14%)`], [1, `hsl(${base - 10} 62% 8%)`]);
  });
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.75 + (o.pulse ?? 0) * 0.25;
  ctx.fillStyle = paint(ctx, "halo" + key, () => {
    const tint = toward(hue(theme.a), 252, 0.45);
    return stops(ctx.createRadialGradient(w / 2, h * 0.08, 0, w / 2, h * 0.08, reach * 0.62),
      [0, `hsl(${tint} 85% 62% / .38)`], [1, `hsl(${tint} 85% 62% / 0)`]);
  });
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = paint(ctx, "floor" + key, () => {
    const tint = toward(hue(theme.b), 256, 0.66);
    return stops(ctx.createRadialGradient(w / 2, h * 1.12, 0, w / 2, h * 1.12, reach * 0.55),
      [0, `hsl(${tint} 85% 58% / .4)`], [1, `hsl(${tint} 85% 58% / 0)`]);
  });
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  if (o.stars === false) return;
  const lvl = o.level ?? 0;
  for (let i = 1; i <= 40; i++) {
    const x = (i * 97.3 + lvl * 13) % w;
    const y = (i * 151.7 + t * (4 + (i % 5) * 2)) % h;
    const lit = 0.3 + (i % 4) * 0.12 + 0.16 * Math.sin(t * 1.6 + i * 2.4);
    ctx.globalAlpha = lit;
    ctx.fillStyle = i % 5 ? "#ffffff" : theme.a;
    if (i % 8 === 0) {
      const s = 3 + lit * 3;
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.quadraticCurveTo(x, y, x + s, y);
      ctx.quadraticCurveTo(x, y, x, y + s);
      ctx.quadraticCurveTo(x, y, x - s, y);
      ctx.quadraticCurveTo(x, y, x, y - s);
      ctx.fill();
    } else {
      const s = i % 3 ? 1.3 : 2;
      ctx.fillRect(x, y, s, s);
    }
  }
  ctx.globalAlpha = 1;
}

// ---------- HUD ----------

export const HUD_H = 40;

/**
 * The standard top HUD: one rounded strip at the top of the playfield with
 * three slots. Left is usually "Level N"/"Wave N", center the key stat
 * (time, moves, distance), right lives or multiplier. Pass "" to skip a slot.
 * Returns the y just below the HUD so games can lay out under it.
 */
export function hud(
  ctx: CanvasRenderingContext2D,
  width: number,
  theme: Theme,
  slots: { left?: string; center?: string; right?: string; lives?: { n: number; max: number } },
  y = 8,
) {
  const x = 8;
  const w = width - 16;
  panel(ctx, x, y, w, HUD_H, { r: HUD_H / 2, alpha: 0.95 });
  const cy = y + HUD_H / 2 + 1;
  let from = x + 14, to = x + w - 14;
  if (slots.left) {
    font(ctx, 13);
    const chip = ctx.measureText(slots.left).width + 24;
    pill(ctx, x + 6, y + 6, chip, HUD_H - 12, accent(ctx, theme, x + 6, x + 6 + chip));
    text(ctx, slots.left, x + 18, cy, 13, C.night, { align: "left" });
    from = x + 6 + chip;
  }
  if (slots.lives) {
    hearts(ctx, x + w - 14, cy, slots.lives.n, slots.lives.max, "right");
    to -= slots.lives.max * 17;
  } else if (slots.right) {
    text(ctx, slots.right, x + w - 16, cy, 14, C.ink, { align: "right" });
    to -= ctx.measureText(slots.right).width;
  }
  if (slots.center) {
    font(ctx, 17);
    const need = ctx.measureText(slots.center).width;
    const centered = Math.min(width / 2 - from, to - width / 2) * 2 - 12;
    // Stay centered while it fits; otherwise use the middle of the free space.
    const mid = need <= centered ? width / 2 : (from + to) / 2;
    text(ctx, slots.center, mid, cy, Math.min(17, 17 * (to - from - 12) / need), C.ink);
  }
  return y + HUD_H + 8;
}

/** Standard lives display: small neon hearts. */
export function hearts(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  n: number,
  max: number,
  align: "left" | "right" | "center" = "left",
) {
  const s = 7;
  const gap = 17;
  const total = (max - 1) * gap;
  let x0 = align === "left" ? x + s : align === "right" ? x - total - s : x - total / 2;
  for (let i = 0; i < max; i++) {
    const cx = x0 + i * gap;
    ctx.beginPath();
    ctx.moveTo(cx, y + s * 0.9);
    ctx.bezierCurveTo(cx - s * 1.4, y - s * 0.1, cx - s * 0.7, y - s * 1.1, cx, y - s * 0.35);
    ctx.bezierCurveTo(cx + s * 0.7, y - s * 1.1, cx + s * 1.4, y - s * 0.1, cx, y + s * 0.9);
    ctx.fillStyle = i < n ? C.bad : "#ffffff22";
    ctx.fill();
    if (i >= n) continue;
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.42, y - s * 0.42, s * 0.24, s * 0.15, -0.6, 0, TAU);
    ctx.fillStyle = "#ffffffb0";
    ctx.fill();
  }
}

/** Thin progress bar (timers, boss HP, level progress). */
export function bar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  frac: number,
  fill: string | CanvasGradient,
  h = 6,
) {
  rrect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = "#ffffff18";
  ctx.fill();
  const f = Math.max(0, Math.min(1, frac));
  if (f > 0) {
    rrect(ctx, x, y, Math.max(h, w * f), h, h / 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (h >= 6 && w * f > h) {
      rrect(ctx, x + h * 0.4, y + h * 0.18, w * f - h * 0.8, h * 0.24, h);
      ctx.fillStyle = "#ffffff66";
      ctx.fill();
    }
  }
}

// ---------- Power-ups ----------

export interface ActivePower {
  icon: string;
  color: string;
  /** Remaining fraction 0..1. */
  frac: number;
}

/** Row of active power-up badges with countdown rings, centered on cx. */
export function powerRow(ctx: CanvasRenderingContext2D, cx: number, y: number, items: ActivePower[]) {
  const r = 15;
  const gap = 38;
  let x = cx - ((items.length - 1) * gap) / 2;
  for (const p of items) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = C.panel;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#ffffff1a";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, p.frac));
    ctx.strokeStyle = p.color;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.lineCap = "butt";
    text(ctx, p.icon, x, y + 1, 14, p.color);
    x += gap;
  }
}

/** Glowing collectible power-up orb in the world. */
export function powerOrb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, icon: string, color: string, t: number) {
  const pulse = r * (1 + Math.sin(t * 6) * 0.06);
  glow(ctx, x, y, pulse * 2, color, 0.6);
  ball(ctx, x, y, pulse, color);
  ctx.beginPath();
  ctx.arc(x, y, pulse * 0.76, 0, TAU);
  ctx.fillStyle = "#14163a";
  ctx.fill();
  if (icon) text(ctx, icon, x, y + r * 0.05, r * 0.95, shade(color, 0.25));
}

// ---------- Buttons & trays ----------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const hit = (r: Rect, px: number, py: number) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;

export interface TrayButton {
  icon: string;
  label: string;
  count?: number;
  color?: string;
  active?: boolean;
  disabled?: boolean;
}

/**
 * Standard bottom tray of power buttons (puzzle games). Draws evenly spaced
 * buttons across the width at y and returns their rects for hit testing.
 */
export function tray(ctx: CanvasRenderingContext2D, width: number, y: number, theme: Theme, buttons: TrayButton[]): Rect[] {
  const pad = 10;
  const gap = 8;
  const bw = (width - pad * 2 - gap * (buttons.length - 1)) / buttons.length;
  const bh = 50;
  return buttons.map((b, i) => {
    const r = { x: pad + i * (bw + gap), y, w: bw, h: bh };
    const col = b.color ?? theme.a;
    const alpha = b.disabled ? 0.42 : 1;
    const ink = b.active ? C.night : col;
    ctx.globalAlpha = alpha;
    block(ctx, r.x, r.y, r.w, r.h, b.active ? col : C.slate, { r: 14, lip: 4, gloss: b.active ? 0.42 : 0.16 });
    text(ctx, b.icon, r.x + r.w / 2 - (b.count !== undefined ? 9 : 0), r.y + 18, 16, ink, { alpha });
    if (b.count !== undefined) text(ctx, String(b.count), r.x + r.w / 2 + 11, r.y + 18, 13, b.active ? ink : C.ink, { alpha });
    text(ctx, b.label, r.x + r.w / 2, r.y + 35, 11, b.active ? ink : "#c9cdec", { weight: 700, alpha });
    ctx.globalAlpha = 1;
    return r;
  });
}

/** Single round action button (e.g. bomb). Returns its rect. */
export function actionButton(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  icon: string,
  color: string,
  count?: number,
): Rect {
  block(ctx, cx - r, cy - r, r * 2, r * 2, C.slate, { r, lip: 4, gloss: 0 });
  ctx.beginPath();
  ctx.arc(cx, cy - 2, r - 3, 0, TAU);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();
  text(ctx, icon, cx, cy - (count !== undefined ? 4 : 0), r * 0.75, color);
  if (count !== undefined) text(ctx, String(count), cx, cy + r * 0.5, 11, C.ink);
  return { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
}

// ---------- Effects ----------

const MAX_P = 260;

/** The sound of a message: bad news, drawn in C.bad, never sounds like a reward. */
const cue = (good: "point" | "banner", color: string) => play(color === BAD ? "miss" : good);

/**
 * Shared juice: pooled particles, floating popups, banners, shake, flash,
 * hit-stop and slow-mo. One instance per run.
 *
 * Per frame:
 *   const sdt = fx.step(dt);          // use sdt for game simulation
 *   ctx.save(); fx.camera(ctx, cx, cy); ...draw world...; fx.drawWorld(ctx); ctx.restore();
 *   ...draw HUD...; fx.drawOverlay(ctx, width, height);
 */
export class Fx {
  // particle pool (struct of arrays)
  private px = new Float32Array(MAX_P);
  private py = new Float32Array(MAX_P);
  private vx = new Float32Array(MAX_P);
  private vy = new Float32Array(MAX_P);
  private life = new Float32Array(MAX_P);
  private max = new Float32Array(MAX_P);
  private size = new Float32Array(MAX_P);
  private kind = new Uint8Array(MAX_P); // 0 dot, 1 streak, 2 ring, 3 chunk
  private color: string[] = new Array(MAX_P).fill("#fff");
  private n = 0;
  private pops: { x: number; y: number; s: string; c: string; t: number; big: boolean }[] = [];
  private banners: { s: string; c: string; t: number; sub?: string }[] = [];
  private shakeAmt = 0;
  private flashCol = "#fff";
  private flashT = 0;
  private stopT = 0;
  private slowT = 0;
  private zoom = 0;
  private reduced = reducedMotion();
  /** Particle budget; lowered automatically when frames run long (slow phones). */
  private cap = MAX_P;
  private slowFrames = 0;
  /** 0..1 danger vignette level; set each frame by the game. */
  danger = 0;
  time = 0;

  /** Advance effects; returns the dt the game should simulate with. */
  step(real: number) {
    const dt = this.dilate(real);
    // Adaptive quality: sustained frames over ~22ms halve the particle budget.
    if (real > 0.022) {
      if (++this.slowFrames > 45 && this.cap > 80) {
        this.cap = Math.max(80, this.cap >> 1);
        this.slowFrames = 0;
      }
    } else if (this.slowFrames > 0) this.slowFrames--;
    this.shakeAmt = Math.max(0, this.shakeAmt - real * 40);
    this.zoom = Math.max(0, this.zoom - real * 0.6);
    this.flashT = Math.max(0, this.flashT - real);
    const k = Math.max(dt, real * 0.5);
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= k;
      if (this.life[i] <= 0) {
        this.kill(i--);
        continue;
      }
      this.px[i] += this.vx[i] * k;
      this.py[i] += this.vy[i] * k;
      if (this.kind[i] !== 2) {
        this.vx[i] *= 0.96;
        this.vy[i] = this.vy[i] * 0.96 + (this.kind[i] === 3 ? 500 : 60) * k;
      }
    }
    for (const p of this.pops) {
      p.t += real;
      p.y -= 40 * real;
    }
    this.pops = this.pops.filter((p) => p.t < 0.9);
    for (const b of this.banners) b.t += real;
    this.banners = this.banners.filter((b) => b.t < 1.4);
    return dt;
  }

  /** Advance the clock: hit-stop freezes simulated time, then slow-mo scales it. */
  private dilate(real: number) {
    this.time += real;
    if (this.stopT > 0) {
      this.stopT -= real;
      return 0;
    }
    if (this.slowT > 0) {
      this.slowT -= real;
      return real * 0.35;
    }
    return real;
  }

  private kill(i: number) {
    const j = --this.n;
    this.px[i] = this.px[j];
    this.py[i] = this.py[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.life[i] = this.life[j];
    this.max[i] = this.max[j];
    this.size[i] = this.size[j];
    this.kind[i] = this.kind[j];
    this.color[i] = this.color[j];
  }

  private add(x: number, y: number, vx: number, vy: number, life: number, size: number, kind: number, color: string) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.px[i] = x;
    this.py[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = this.max[i] = life;
    this.size[i] = size;
    this.kind[i] = kind;
    this.color[i] = color;
  }

  /** Sparks + dots flying out. */
  burst(x: number, y: number, color: string, count = 16, speed = 220) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const s = speed * (0.35 + Math.random() * 0.8);
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.35 + Math.random() * 0.45, 1.5 + Math.random() * 2.5, i % 3 ? 0 : 1, color);
    }
  }

  /** Heavier falling chunks (bricks, rocks, gems). */
  debris(x: number, y: number, color: string, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const s = 120 + Math.random() * 220;
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.6 + Math.random() * 0.4, 3 + Math.random() * 3, 3, color);
    }
  }

  /** Expanding shockwave ring. */
  ring(x: number, y: number, color: string, radius = 60) {
    this.add(x, y, radius / 0.45, 0, 0.45, 3, 2, color);
  }

  /** Floating "+N" or short word. */
  popup(x: number, y: number, s: string, color: string = C.ink, big = false) {
    cue("point", color);
    if (this.pops.length > 24) this.pops.shift();
    this.pops.push({ x, y, s, c: color, t: 0, big });
  }

  /** Centered punch-in banner ("LEVEL 3", "MAGNET!", "COMBO x4"). */
  banner(s: string, color: string = C.ink, sub?: string) {
    cue("banner", color);
    this.banners = [{ s, c: color, t: 0, sub }];
  }

  shake(amount = 6) {
    if (!this.reduced) this.shakeAmt = Math.max(this.shakeAmt, amount);
  }
  flash(color = "#ffffff") {
    if (this.reduced) return;
    this.flashCol = color;
    this.flashT = 0.09;
  }
  hitStop(seconds = 0.06) {
    this.stopT = Math.max(this.stopT, seconds);
  }
  slowMo(seconds = 0.5) {
    this.slowT = Math.max(this.slowT, seconds);
  }
  punch(amount = 0.04) {
    if (!this.reduced) this.zoom = Math.max(this.zoom, amount);
  }

  /** The standard "big moment" combo: hit-stop, shake, ring, burst, punch. */
  impact(x: number, y: number, color: string, power = 1) {
    play("thud");
    this.hitStop(0.04 + 0.03 * power);
    this.shake(4 + 5 * power);
    this.punch(0.02 * power);
    this.ring(x, y, color, 40 + 40 * power);
    this.burst(x, y, color, Math.round(12 + 14 * power));
  }

  /** Power-up pickup: flash, banner, ring, burst. */
  pickup(x: number, y: number, name: string, color: string) {
    play("power");
    this.flash(color);
    this.banner(name.toUpperCase() + "!", color);
    this.ring(x, y, color, 70);
    this.burst(x, y, color, 20);
  }

  /** Apply shake + zoom punch around (cx, cy). Call inside ctx.save(). */
  camera(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
    const z = 1 + this.zoom;
    const s = this.shakeAmt;
    ctx.translate(cx + (Math.random() - 0.5) * s, cy + (Math.random() - 0.5) * s);
    ctx.scale(z, z);
    ctx.translate(-cx, -cy);
  }

  /** Particles and popups, in world space. */
  drawWorld(ctx: CanvasRenderingContext2D) {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < this.n; i++) {
      const a = this.life[i] / this.max[i];
      ctx.globalAlpha = a;
      const c = this.color[i];
      const k = this.kind[i];
      if (k === 2) {
        const r = (1 - a) * this.vx[i] * 0.45;
        ctx.beginPath();
        ctx.arc(this.px[i], this.py[i], r, 0, TAU);
        ctx.lineWidth = 3 * a + 0.5;
        ctx.strokeStyle = c;
        ctx.stroke();
      } else if (k === 1) {
        ctx.beginPath();
        ctx.moveTo(this.px[i], this.py[i]);
        ctx.lineTo(this.px[i] - this.vx[i] * 0.05, this.py[i] - this.vy[i] * 0.05);
        ctx.lineWidth = this.size[i];
        ctx.strokeStyle = c;
        ctx.stroke();
      } else {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(this.px[i], this.py[i], this.size[i] * (k === 3 ? 0.65 : (a + 0.3) * 0.6), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    for (const p of this.pops) {
      const a = 1 - p.t / 0.9;
      const sc = p.t < 0.12 ? 0.6 + (p.t / 0.12) * 0.6 : 1.2 - Math.min(0.2, (p.t - 0.12) * 0.5);
      text(ctx, p.s, p.x, p.y, (p.big ? 24 : 17) * sc, p.c, { alpha: a, weight: 900, outline: true });
    }
  }

  /** Banners, flash, danger vignette, in screen/playfield space. */
  drawOverlay(ctx: CanvasRenderingContext2D, width: number, height: number) {
    if (this.danger > 0) {
      const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.75);
      v.addColorStop(0, "#ff274000");
      v.addColorStop(1, `rgba(255,39,64,${(0.25 + Math.sin(this.time * 6) * 0.12) * this.danger})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, width, height);
    }
    for (const b of this.banners) {
      const t = b.t;
      const a = t < 1.1 ? 1 : 1 - (t - 1.1) / 0.3;
      const s = t < 0.15 ? 0.4 + (t / 0.15) * 0.75 : t < 0.3 ? 1.15 - ((t - 0.15) / 0.15) * 0.15 : 1;
      ctx.save();
      ctx.translate(width / 2, height * 0.3);
      ctx.rotate((1 - Math.min(1, t / 0.3)) * -0.06);
      ctx.scale(s, s);
      const size = Math.min(34, (width * 0.85) / Math.max(5, b.s.length * 0.62));
      text(ctx, b.s, 0, 0, size, b.c, { weight: 900, glow: b.c, outline: true, alpha: Math.max(0, a) });
      if (b.sub) text(ctx, b.sub, 0, size * 0.85, 14, C.ink, { alpha: Math.max(0, a), outline: true });
      ctx.restore();
    }
    if (this.flashT > 0) {
      ctx.globalAlpha = (this.flashT / 0.09) * 0.25;
      ctx.fillStyle = this.flashCol;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
  }
}

// ---------- Combo / fever ----------

/**
 * Standard combo meter: call hit() on each scoring action, tick(dt) per frame.
 * mult rises with the chain; at FEVER_AT the game enters fever for a few
 * seconds (points x2, tinted background via fx banner + `fever > 0`).
 */
export class Combo {
  count = 0;
  timer = 0;
  fever = 0;
  constructor(private window = 2, private feverAt = 10, private feverTime = 5) {}
  get mult() {
    return (1 + Math.min(4, Math.floor(this.count / 3))) * (this.fever > 0 ? 2 : 1);
  }
  /** Returns true when this hit started fever. */
  hit() {
    this.count++;
    this.timer = this.window;
    if (this.count === this.feverAt && this.fever <= 0) {
      this.fever = this.feverTime;
      return true;
    }
    return false;
  }
  reset() {
    this.count = 0;
    this.timer = 0;
  }
  tick(dt: number) {
    if (this.timer > 0 && (this.timer -= dt) <= 0) this.count = 0;
    if (this.fever > 0) this.fever -= dt;
  }
}
