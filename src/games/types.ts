/** Contract every game in src/games/g/<slug>.ts must follow. */
export interface GameApi {
  /** 2D context, already scaled for devicePixelRatio. Draw in CSS pixels. */
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  /** Playfield size in CSS pixels. Fixed for the life of one run. */
  w: number;
  h: number;
  /** Update the score shown in the top bar. */
  setScore(score: number): void;
  /** End the run: shows an overlay with the message and a "Play again" button. */
  gameOver(message?: string): void;
}

/** Start a run. Return a cleanup that stops loops and removes listeners. */
export type StartGame = (api: GameApi) => () => void;
