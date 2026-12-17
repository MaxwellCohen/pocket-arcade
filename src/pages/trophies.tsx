import { useSignal, useSignalEffect } from "@preact/signals";
import { games } from "../games/registry";
import { progress, trophies } from "../components/trophies";
import { pageHead } from "./_seo";

export const RENDER_MODE = "ssg";

export function head() {
  return pageHead(
    "Trophies and streaks · Pocket Arcade",
    "Track runs, win streaks, and unlocked looks across every Pocket Arcade game. Scores stay on this device.",
    "/trophies",
  );
}

export function Component() {
  const state = useSignal(progress(false));
  useSignalEffect(() => { state.value = progress(); });
  const data = state.value;
  const groups = [
    { title: "Across the arcade", items: data.global },
    ...games.map(g => ({ title: <a href={`/play/${g.slug}`}>{g.emoji} {g.name} →</a>, items: trophies(g, data) })),
  ];
  const all = groups.flatMap(group => group.items);
  return <div class="home collection">
    <a class="trophy-link" href="/">← All games</a>
    <header class="hero"><h1>Trophies</h1><p>{all.filter(t => t.earned).length} of {all.length} earned</p></header>
    {groups.map(({ title, items }, i) => <section key={i}>
      <h2 class="section">{title}</h2>
      <ul class="awards">{items.map(t => <li key={t.name} class={t.earned ? "earned" : ""}>
        <span>{t.earned ? "🏆" : "🔒"}</span>
        <div><strong>{t.name}</strong><small>{t.hint}</small></div>
      </li>)}</ul>
    </section>)}
  </div>;
}
