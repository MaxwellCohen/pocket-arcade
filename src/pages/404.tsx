export function head() {
  return { title: "Game not found · Pocket Arcade", meta: [{ content: "noindex", name: "robots" }] };
}

export function Component() {
  return (
    <div class="home lost">
      <div class="sky" aria-hidden="true" />
      <header class="hero">
        <div class="sheet-emoji" aria-hidden="true">🕹️</div>
        <h1>404 · Game over</h1>
        <p>We couldn't find that page.</p>
      </header>
      <a class="play-again" href="/">Back to Pocket Arcade</a>
    </div>
  );
}
