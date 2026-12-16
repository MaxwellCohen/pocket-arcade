export function head() {
  return { title: "Not found", meta: [{ content: "noindex", name: "robots" }] };
}

export function Component() {
  return (
    <div class="home">
      <h1>Not found</h1>
      <a href="/">Back to the arcade</a>
    </div>
  );
}
