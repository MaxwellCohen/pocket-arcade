// A game that does only what the test tells it. The player oracle puts it in
// place of two real games (`vi.mock`), so a history can score and end a run
// at will through the same `GameApi` every real game gets.
import type { GameApi, GameMeta, StartGame } from "../../src/games/types";

export const runs: { api: GameApi; stopped: boolean }[] = [];

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "" },
    { id: "blitz", name: "Blitz", desc: "" },
  ],
  howTo: ["Follow the script."],
};

const start: StartGame = (api) => {
  const run = { api, stopped: false };
  runs.push(run);
  return () => {
    run.stopped = true;
  };
};
export default start;
