import { looks } from "./trophies";

export interface Goal {
  /** The score that reaches it. */
  at: number;
  /** "best", or the look it unlocks. Fits after "120 to ...". */
  name: string;
}

/**
 * What one run can still reach, nearest first: the best score from before it,
 * and the looks that no earlier run of this game (`top`) unlocked.
 */
export function runGoals(unlock: readonly number[], top: number, before: number): Goal[] {
  const goals = unlock.map((at, i) => ({ at, name: looks[i + 1] })).filter((goal) => goal.at > top);
  if (before > 0) goals.push({ at: before + 1, name: "best" });
  return goals.sort((a, b) => a.at - b.at);
}

/** The goal a score is chasing: the nearest one above it. */
export const nextGoal = (goals: Goal[], score: number) => goals.find((goal) => goal.at > score);

/** How the bar shows it: a short label, and how far the score is from the goal before. */
export function chase(goals: Goal[], score: number) {
  const goal = nextGoal(goals, score);
  if (!goal) return { label: goals.length ? "Every goal beaten!" : "", done: 1 };
  const from = goals[goals.indexOf(goal) - 1]?.at ?? 0;
  return { label: `${(goal.at - score).toLocaleString()} to ${goal.name}`, done: Math.max(0, (score - from) / (goal.at - from)) };
}

/** Shown once, when the run reaches it. */
export const cheer = ({ name }: Goal) => name === "best" ? "New best!" : `${name} score reached!`;
