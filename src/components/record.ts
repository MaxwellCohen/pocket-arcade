import { dailyKey } from "./daily";
import type { Difficulty } from "../games/types";

export interface Settings {
  mode: string;
  difficulty: Difficulty;
  /** The Daily date, for a run that counts for that day only. */
  date?: string;
}

/** The closing messages of a won game; the others only end a run. */
const WIN =
  /^(2048!|Match won!|You win!|All 33 pairs!|(All fields|Field) cleared!|All levels clear!|Solved in |Cleared in |Board filled!|2000 m in )/;

const bestKey = (slug: string, s: Settings) =>
  s.date ? dailyKey(s.date, slug) : `arcade:best:${slug}:${s.mode}:${s.difficulty}`;

function store(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch {}
}

export function readBest(slug: string, s: Settings): number {
  try {
    return Number(localStorage.getItem(bestKey(slug, s))) || 0;
  } catch {
    return 0;
  }
}

/** Opens the record of one run, which remembers the best from before it. */
export function openRecord(slug: string, s: Settings) {
  const before = readBest(slug, s);
  // A Daily counts as played once it starts, even at 0.
  if (s.date) store(bestKey(slug, s), String(before));
  /** Stores the score if it is the best; safe to call at any moment. */
  const keep = (score: number) => {
    if (score > readBest(slug, s)) store(bestKey(slug, s), String(score));
  };
  return {
    before,
    keep,
    /** Closes the run, and tells whether its score is a new best. */
    finish(score: number, message = "") {
      keep(score);
      if (s.difficulty === "hard" && WIN.test(message)) store("arcade:hardWin", "1");
      return score > before;
    },
  };
}
