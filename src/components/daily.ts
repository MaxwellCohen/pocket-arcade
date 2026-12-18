export function localDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const dailyKey = (date: string, slug: string) => `arcade:daily:${date}:${slug}`;

export function dailyBest(date: string, slug: string) {
  try {
    const value = localStorage.getItem(dailyKey(date, slug));
    if (value !== null) return `Today's best: ${Number(value).toLocaleString()}`;
  } catch {}
  return "Not played yet";
}

export function streak(date: string, record = false) {
  const day = Date.parse(date) / 86400000;
  try {
    const key = "arcade:streak";
    const last = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (last.day > day) return Number(record);
    if (last.day === day) return last.count as number;
    const count = (last.day === day - 1 ? last.count : 0) + Number(record);
    if (record) localStorage.setItem(key, JSON.stringify({ day, count }));
    return count as number;
  } catch {
    return Number(record);
  }
}

export function dailyRandom(seed: string) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.codePointAt(0)!, 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
