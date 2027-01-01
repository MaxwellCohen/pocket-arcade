import type { Theme } from "./kit";

export type Difficulty = "easy" | "normal" | "hard";

export interface GameMode {
  id: string;
  name: string;
  /** One short line shown under the mode chips. */
  desc: string;
}

/** Exported by each game as `export const meta`. The harness shows it on the start sheet. */
export interface GameMeta {
  /** First mode is the default. */
  modes: GameMode[];
  /** 1-3 short how-to-play lines. */
  howTo: string[];
  /** Keyboard/mouse hints shown on desktop, e.g. "← → move". */
  keys?: string[];
}

/** Contract every game in src/games/g/<slug>.ts must follow. */
export interface GameApi {
  /** 2D context, already scaled for devicePixelRatio. Draw in CSS pixels. */
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  /** Playfield size in CSS pixels. Fixed for the life of one run, unless the game returns `resize`. */
  w: number;
  h: number;
  /** The game's accent colors (from the registry). Use with ./kit. */
  theme: Theme;
  /** Mode id chosen on the start sheet (one of meta.modes). */
  mode: string;
  difficulty: Difficulty;
  /** Short vibration on phones that support it (tap: light, hit: medium, big: game-changing moment). */
  haptic(kind: "tap" | "hit" | "big"): void;
  /**
   * True while the player has paused (pause button, or app/tab went to the
   * background). While paused: skip simulation, timers and input, keep
   * drawing the last frame, and on resume do not apply the elapsed time
   * (reset your last-frame timestamp so dt stays small).
   */
  isPaused(): boolean;
  /** True during a Daily Challenge run. */
  daily: boolean;
  /** Use for ALL gameplay randomness (seeded during daily runs). Cosmetic effects may use Math.random. */
  random(): number;
  /** Unlocked look: 0 default, 1 Silver, 2 Gold. */
  skin: number;
  /** Update the score shown in the top bar. */
  setScore(score: number): void;
  /** End the run: shows an overlay with the message and a "Play again" button. */
  gameOver(message?: string): void;
}

/**
 * Start a run. The harness calls this after the player taps Play on the start
 * sheet, so the game begins immediately (show a short "Ready" banner, no
 * title screen). Return a cleanup that stops loops and removes listeners.
 */
export type StartGame = (api: GameApi) => StopGame;

export interface StopGame {
  (): void;
  /**
   * For a game that can lay itself out again mid-run: the playfield is now
   * w x h, and the canvas is blank, so draw at once, even while paused.
   * Without it, the page scales the picture to fit.
   */
  resize?(w: number, h: number): void;
}
