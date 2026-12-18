/**
 * Pocket Arcade design kit: the one visual language every game uses.
 * All functions draw in the caller's current transform (usually the game's
 * logical playfield), so pass sizes in those units.
 */

export interface Theme {
  /** Game accent, from the registry gradient. */
  a: string;
  b: string;
}

export const FONT = 'ui-rounded, "SF Pro Rounded", system-ui, -apple-system, sans-serif';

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
  bad: "#ff4d6d",
  warn: "#ffd84d",
  info: "#3defff",
  gold: "#ffc94d",
  violet: "#8f7bff",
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

// ---------- Surfaces ----------

export function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** Standard card/panel: dark surface, hairline border. */
export function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  o: { r?: number; fill?: string | CanvasGradient; border?: string; alpha?: number } = {},
) {
  rrect(ctx, x, y, w, h, o.r ?? 14);
  ctx.globalAlpha = o.alpha ?? 0.92;
  ctx.fillStyle = o.fill ?? C.panel;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1;
  ctx.strokeStyle = o.border ?? C.line;
  ctx.stroke();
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
}

// ---------- Background ----------

/**
 * Shared backdrop: deep vertical gradient, accent haze, slow drifting stars.
 * `level` shifts the haze hue a little so progress reads.
 */
export function backdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  theme: Theme,
  o: { level?: number; pulse?: number; stars?: boolean } = {},
) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#141833");
  g.addColorStop(1, C.bgDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const hz = ctx.createRadialGradient(w * 0.5, h * 0.12, 0, w * 0.5, h * 0.12, Math.max(w, h) * 0.8);
  hz.addColorStop(0, theme.a + "33");
  hz.addColorStop(1, theme.a + "00");
  ctx.globalAlpha = 0.7 + (o.pulse ?? 0) * 0.3;
  ctx.fillStyle = hz;
  ctx.fillRect(0, 0, w, h);
  const hz2 = ctx.createRadialGradient(w, h, 0, w, h, Math.max(w, h) * 0.7);
  hz2.addColorStop(0, theme.b + "26");
  hz2.addColorStop(1, theme.b + "00");
  ctx.fillStyle = hz2;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  if (o.stars === false) return;
  const lvl = o.level ?? 0;
  for (let i = 1; i <= 40; i++) {
    const sx = (i * 97.3 + lvl * 13) % w;
    const sy = (i * 151.7 + t * (4 + (i % 5) * 2)) % h;
    ctx.globalAlpha = 0.25 + (i % 4) * 0.12;
    ctx.fillStyle = i % 7 ? "#ffffff" : theme.a;
    ctx.fillRect(sx, sy, i % 3 ? 1.2 : 2, i % 3 ? 1.2 : 2);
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
  panel(ctx, x, y, w, HUD_H, { r: HUD_H / 2, alpha: 0.85 });
  const cy = y + HUD_H / 2 + 1;
  if (slots.left) text(ctx, slots.left, x + 16, cy, 14, theme.a, { align: "left" });
  if (slots.center) text(ctx, slots.center, width / 2, cy, 17, C.ink);
  if (slots.lives) hearts(ctx, x + w - 14, cy, slots.lives.n, slots.lives.max, "right");
  else if (slots.right) text(ctx, slots.right, x + w - 16, cy, 14, C.ink, { align: "right" });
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
  const pulse = 1 + Math.sin(t * 6) * 0.08;
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2 * pulse);
  g.addColorStop(0, color + "88");
  g.addColorStop(1, color + "00");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2 * pulse, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  ctx.beginPath();
  ctx.arc(x, y, r * pulse, 0, TAU);
  ctx.fillStyle = C.panel;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();
  text(ctx, icon, x, y + 1, r * 1.05, color);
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
    ctx.globalAlpha = b.disabled ? 0.4 : 1;
    panel(ctx, r.x, r.y, r.w, r.h, { r: 12, fill: b.active ? C.panelHi : C.panel, border: b.active ? col : C.line });
    text(ctx, b.icon, r.x + r.w / 2 - (b.count !== undefined ? 9 : 0), r.y + 18, 15, col);
    if (b.count !== undefined) text(ctx, String(b.count), r.x + r.w / 2 + 10, r.y + 18, 13, C.ink);
    text(ctx, b.label, r.x + r.w / 2, r.y + 37, 11, C.muted, { weight: 700 });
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
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = C.panel;
  ctx.globalAlpha = 0.9;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();
  text(ctx, icon, cx, cy - (count !== undefined ? 4 : 0), r * 0.75, color);
  if (count !== undefined) text(ctx, String(count), cx, cy + r * 0.5, 11, C.ink);
  return { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
}

// ---------- Effects ----------

const MAX_P = 260;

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
    if (this.pops.length > 24) this.pops.shift();
    this.pops.push({ x, y, s, c: color, t: 0, big });
  }

  /** Centered punch-in banner ("LEVEL 3", "MAGNET!", "COMBO x4"). */
  banner(s: string, color: string = C.ink, sub?: string) {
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
    this.hitStop(0.04 + 0.03 * power);
    this.shake(4 + 5 * power);
    this.punch(0.02 * power);
    this.ring(x, y, color, 40 + 40 * power);
    this.burst(x, y, color, Math.round(12 + 14 * power));
  }

  /** Power-up pickup: flash, banner, ring, burst. */
  pickup(x: number, y: number, name: string, color: string) {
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
        const s = this.size[i] * (k === 3 ? 1 : a + 0.3);
        ctx.fillStyle = c;
        ctx.fillRect(this.px[i] - s / 2, this.py[i] - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    for (const p of this.pops) {
      const a = 1 - p.t / 0.9;
      const sc = p.t < 0.12 ? 0.6 + (p.t / 0.12) * 0.6 : 1.2 - Math.min(0.2, (p.t - 0.12) * 0.5);
      text(ctx, p.s, p.x, p.y, (p.big ? 24 : 17) * sc, p.c, { alpha: a, weight: 900 });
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
      text(ctx, b.s, 0, 0, size, b.c, { weight: 900, glow: b.c, alpha: Math.max(0, a) });
      if (b.sub) text(ctx, b.sub, 0, size * 0.85, 14, C.muted, { alpha: Math.max(0, a) });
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
