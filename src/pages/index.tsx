import { games } from "../games/registry";

export const RENDER_MODE = "ssg";

export function Component() {
  return (
    <div class="home">
      <div class="sky" aria-hidden="true" />
      <header class="hero">
        <h1>Pocket<span>Arcade</span></h1>
        <p>{games.length} games · tap to play</p>
      </header>
      <ul class="grid">
        {games.map((g, i) => (
          <li key={g.slug} style={{ "--a": g.colors[0], "--b": g.colors[1], "--i": i }}>
            <a href={`/play/${g.slug}`} class="card">
              <span class="art"><span class="emoji">{g.emoji}</span></span>
              <span class="name">{g.name}</span>
              <span class="blurb">{g.blurb}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
