import { useEffect, useState } from "preact/hooks";
import { games } from "../games/registry";
import { progress, trophies } from "../components/trophies";
import { pageHead } from "./_seo";

export const RENDER_MODE = "ssg";

export function head() {
  return pageHead("Trophies · Pocket Arcade", "Track your runs, streaks and unlocked looks.", "/trophies", "/og.png");
}

export function Component() {
  const [data, setData] = useState(() => progress(false));
  useEffect(() => setData(progress()), []);
  const groups = [
    { title: "Across the arcade", items: data.global },
    ...games.map(g => ({ title: <a href={`/play/${g.slug}`}>{g.emoji} {g.name} →</a>, items: trophies(g, data) })),
  ];
  const all = groups.flatMap(group => group.items);
  return <main class="home collection">
    <a class="trophy-link" href="/">← All games</a>
    <header class="hero"><h1>Trophies</h1><p>{all.filter(t => t.earned).length} of {all.length} earned</p></header>
    {groups.map(({ title, items }, i) => <section key={i}>
      <h2 class="section">{title}</h2>
      <ul class="awards">{items.map(t => <li key={t.name} class={t.earned ? "earned" : ""}>
        <span>{t.earned ? "🏆" : "🔒"}</span>
        <div><strong>{t.name}</strong><small>{t.hint}</small></div>
      </li>)}</ul>
    </section>)}
  </main>;
}
