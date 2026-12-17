import { dailyBest, localDate, streak } from "../components/daily";
import { pageHead } from "./_seo";
import { img } from "../images";
import { useSignal, useSignalEffect } from "@preact/signals";
import { categories, games, getGame, thumbUrl, type Category, type GameInfo } from "../games/registry";

export const RENDER_MODE = "ssg";

export function head() {
  return pageHead("Pocket Arcade · Free games for your phone",
    `Play ${games.length} free action, puzzle and quick-play games in your browser. Tap to start, beat your best score and play offline.`,
    "/");
}


function Thumbnail({ game, kind, priority = false }: {
  game: GameInfo; kind?: "shot" | "feature-shot"; priority?: boolean;
}) {
  const src = (w: number) => `${img(`/thumbs/${game.slug}-${w}.webp`)} ${w}w`;
  const sizes = kind === "shot"
    ? "(max-width: 351px) calc(100vw - 48px), (max-width: 519px) calc(50vw - 40px), (max-width: 687px) calc(33.33vw - 38px), 150px"
    : kind === "feature-shot" ? "104px" : "64px";
  return (
    <picture class="thumbnail">
      <source type="image/webp" sizes={sizes}
        srcSet={[180, 280, 360].map(src).join(", ")} />
      <img class={kind} src={thumbUrl(game.slug)!} alt="" width={360} height={450}
        loading={priority || kind === "feature-shot" ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"} decoding="async" />
    </picture>
  );
}

function DailyChallenge() {
  const clock$ = useSignal<Date | null>(null);
  useSignalEffect(() => {
    const tick = () => { clock$.value = new Date(); };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  });
  const now = clock$.value;
  if (!now) return <div class="daily" aria-hidden="true" />;
  const date = localDate(now);
  const game = games[(Date.parse(date) / 86400000) % games.length];
  const left = Math.ceil((new Date(now).setHours(24, 0, 0, 0) - now.getTime()) / 1000);
  const clock = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
    .map((n) => String(n).padStart(2, "0")).join(":");
  return (
    <a class="daily" href={`/play/${game.slug}?daily=1`}>
      <span class="mini-art"><Thumbnail game={game} /></span>
      <span>
        <span class="kicker">Daily Challenge</span>
        <strong>{game.name}</strong>
        {dailyBest(date, game.slug)}
      </span>
      <span class="daily-clock">🔥 {streak(date)} day streak<br />Next in<br />{clock}</span>
    </a>
  );
}

function Card({ g, i, best }: { g: GameInfo; i: number; best?: number }) {
  return (
    <li style={{ "--a": g.colors[0], "--b": g.colors[1], "--i": i }}>
      <a href={`/play/${g.slug}`} class="card">
        <span class="art">
          {thumbUrl(g.slug) ? <Thumbnail game={g} kind="shot" priority={i === 0} /> : <span class="emoji">{g.emoji}</span>}
          {g.isNew && <span class="tag">NEW</span>}
          {best ? <span class="best-badge">★ {best.toLocaleString()}</span> : null}
        </span>
        <span class="name">{g.name}</span>
        <span class="blurb">{g.blurb}</span>
      </a>
    </li>
  );
}

export function Component() {
  const filter = useSignal<Category | "all">("all");
  const recent$ = useSignal<GameInfo[]>([]);
  const bests$ = useSignal<Record<string, number>>({});

  useSignalEffect(() => {
    try {
      const slugs: string[] = JSON.parse(localStorage.getItem("arcade:recent") ?? "[]");
      recent$.value = slugs.map((s) => getGame(s)).filter((g): g is GameInfo => !!g);
      const b: Record<string, number> = {};
      for (let k = 0; k < localStorage.length; k++) {
        const key = localStorage.key(k)!;
        if (!key.startsWith("arcade:best:")) continue;
        const slug = key.split(":")[2];
        b[slug] = Math.max(b[slug] ?? 0, Number(localStorage.getItem(key)) || 0);
      }
      bests$.value = b;
    } catch {}
  });

  const recent = recent$.value;
  const bests = bests$.value;

  const featured = recent[0] ?? getGame("strike")!;
  const shown = filter.value === "all" ? games : games.filter((g) => g.category === filter.value);

  return (
    <div class="home">
      <div class="sky" aria-hidden="true" />
      <header class="hero">
        <h1>Pocket<span>Arcade</span></h1>
        <p>{games.length} games · tap to play · <a class="trophy-link" href="/trophies">🏆 Trophies</a></p>
      </header>

      <a href={`/play/${featured.slug}`} class="feature" style={{ "--a": featured.colors[0], "--b": featured.colors[1] }}>
        <div class="feature-text">
          <span class="kicker">{recent.length ? "Last played" : "Featured"}</span>
          <span class="feature-name">{featured.name}</span>
          <span class="feature-blurb">{featured.blurb}</span>
          <span class="feature-cta">{recent.length ? "Continue" : "Play now"}</span>
        </div>
        {thumbUrl(featured.slug) ? <Thumbnail game={featured} kind="feature-shot" /> : <span class="feature-emoji">{featured.emoji}</span>}
      </a>

      <DailyChallenge />

        <section>
          <h2 class="section">{recent.length ? "Jump back in" : "Quick picks"}</h2>
          <ul class="recent">
            {(recent.length ? recent : games.slice(0, 8)).map((g) => (
              <li key={g.slug} style={{ "--a": g.colors[0], "--b": g.colors[1] }}>
                <a href={`/play/${g.slug}`} class="mini">
                  <span class="mini-art">{thumbUrl(g.slug) ? <Thumbnail game={g} /> : g.emoji}</span>
                  <span class="mini-name">{g.name}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>

      <div class="filters" role="group" aria-label="Filter games">
        {[{ id: "all" as const, name: "All" }, ...categories].map((c) => (
          <button key={c.id} aria-pressed={filter.value === c.id} class={`chip ${filter.value === c.id ? "on" : ""}`} onClick={() => filter.value = c.id}>
            {c.name}
            <span class="count">{c.id === "all" ? games.length : games.filter((g) => g.category === c.id).length}</span>
          </button>
        ))}
      </div>

      <ul class="grid" key={filter.value}>
        {shown.map((g, i) => <Card key={g.slug} g={g} i={i} best={bests[g.slug]} />)}
      </ul>
      <footer>
        <p>Play offline — add to Home Screen</p>
        <p>No tracking. Scores stay on this device.</p>
        <p>© {new Date().getFullYear()} Pocket Arcade</p>
      </footer>
    </div>
  );
}
