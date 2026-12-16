import { games } from "../games/registry";

export const RENDER_MODE = "ssg";

export function Component() {
  return (
    <div class="home">
      <h1>Pocket Arcade</h1>
      <ul class="grid">
        {games.map((g) => (
          <li key={g.slug}>
            <a href={`/play/${g.slug}`} class="card">
              <span class="emoji">{g.emoji}</span>
              <span class="name">{g.name}</span>
              <span class="blurb">{g.blurb}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
