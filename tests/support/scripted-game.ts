// A game that does only what the test tells it. The player oracle puts it in
// place of two real games (`vi.mock`), so a history can score and end a run
// at will through the same `GameApi` every real game gets.
import type { GameApi, GameMeta, StartGame } from "../../src/games/types";

export const runs: { api: GameApi; stopped: boolean; size: { w: number; h: number }; told: string[] }[] = [];

/** Whether the next run offers to lay itself out again at a new size. */
export const script = { fluid: false };

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "" },
    { id: "blitz", name: "Blitz", desc: "" },
  ],
  howTo: ["Follow the script."],
};

const start: StartGame = (api) => {
  const run = { api, stopped: false, size: { w: api.w, h: api.h }, told: [] as string[] };
  runs.push(run);
  const stop = () => {
    run.stopped = true;
  };
  if (!script.fluid) return stop;
  return Object.assign(stop, {
    resize(w: number, h: number) {
      run.size = { w, h };
      run.told.push(`${w}x${h}`);
    },
  });
};
export default start;
