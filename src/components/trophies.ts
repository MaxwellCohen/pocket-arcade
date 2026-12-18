import { games, type GameInfo } from "../games/registry";
import { localDate, streak } from "./daily";

export const looks = ["Classic", "Silver", "Gold"];

export function progress(read = true) {
  const best: Record<string, number> = {};
  const runs: Record<string, number> = {};
  let hard = false, variety = false, days = 0;
  if (read) try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      const [prefix, type, id, dailySlug] = key.split(":");
      if (prefix !== "arcade") continue;
      if (type === "runs") runs[id] = Number(localStorage.getItem(key)) || 0;
      if (type !== "best" && type !== "daily") continue;
      const slug = type === "daily" ? dailySlug : id;
      best[slug] = Math.max(best[slug] || 0, Number(localStorage.getItem(key)) || 0);
    }
    hard = !!localStorage.getItem("arcade:hardWin");
    variety = !!localStorage.getItem("arcade:variety");
    days = Math.max(streak(localDate()), Number(localStorage.getItem("arcade:longest")) || 0);
  } catch {}
  const counts = games.map(g => runs[g.slug] || 0);
  const played = counts.filter(Boolean).length;
  const total = counts.reduce((a, b) => a + b, 0);
  return { best, runs, days, global: [
    { name: "Explorer", hint: "Play 5 games", earned: played >= 5 },
    { name: "Regular", hint: "Play 15 games", earned: played >= 15 },
    { name: "Full house", hint: `Play all ${games.length} games`, earned: played === games.length },
    { name: "On fire", hint: "Play the Daily 3 days in a row", earned: days >= 3 },
    { name: "Unstoppable", hint: "Play the Daily 7 days in a row", earned: days >= 7 },
    { name: "Hard earned", hint: "Win a game on Hard", earned: hard },
    { name: "Centurion", hint: "Play 100 runs", earned: total >= 100 },
    { name: "All angles", hint: "Try every mode of one game", earned: variety },
  ] };
}

export function trophies(g: GameInfo, p: ReturnType<typeof progress>) {
  return [
    { name: "First run", hint: "Play once", earned: !!p.runs[g.slug] },
    ...g.unlock.map((score, i) => ({
      name: looks[i + 1] + " look unlocked", hint: "Score " + score.toLocaleString("en-US"),
      earned: p.best[g.slug] >= score,
    })),
  ];
}

export function recordRun(slug: string, mode: string, modes: string[], days: number) {
  try {
    const longest = Number(localStorage.getItem("arcade:longest")) || 0;
    localStorage.setItem("arcade:longest", String(Math.max(longest, days)));
    const key = `arcade:played:${slug}:`;
    localStorage.setItem(key + mode, "1");
    if (modes.length > 1 && modes.every(id => localStorage.getItem(key + id)))
      localStorage.setItem("arcade:variety", "1");
  } catch {}
}
