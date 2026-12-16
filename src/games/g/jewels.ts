import type { StartGame } from "../types";

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 440);
  const left = (w - 360 * scale) / 2;
  const top = (h - 440 * scale) / 2;
  c.fillStyle = "#0d0f1a";
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(left, top);
  c.scale(scale, scale);
  c.beginPath();
  c.rect(0, 0, 360, 440);
  c.clip();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const controls = new AbortController();
  let frame = 0;
  let last = performance.now();
  let running = false;

  const colors = ["#ff647f", "#64dbff", "#ffca54", "#5ae5a3", "#ba8cff", "#ff984c"];
  const board: number[] = [];
  let selected = -1;
  let cursor = -1;
  let anchor: PointerEvent | undefined;
  let origin = -1;
  let deadline = 0;
  let seconds = 60;
  let score = 0;
  let combo = 1;
  let phase: "idle" | "swap" | "return" | "clear" | "drop" = "idle";
  let progress = 0;
  let pair = [-1, -1];
  let matched = new Set<number>();
  const falls = new Array<number>(64).fill(0);

  function matches() {
    const found = new Set<number>();
    for (let i = 0; i < 64; i++) {
      for (const d of [1, 8]) {
        if (d === 1 && i % 8 > 5) continue;
        if (board[i] === board[i + d] && board[i] === board[i + 2 * d]) {
          found.add(i).add(i + d).add(i + 2 * d);
        }
      }
    }
    return found;
  }

  function swap(a: number, b: number) {
    [board[a], board[b]] = [board[b], board[a]];
  }

  function playable() {
    for (let i = 0; i < 64; i++) {
      for (const j of [i + 1, i + 8]) {
        if (j >= 64 || (j === i + 1 && i % 8 === 7)) continue;
        swap(i, j);
        const valid = matches().size > 0;
        swap(i, j);
        if (valid) return true;
      }
    }
    return false;
  }

  function deal() {
    do {
      for (let i = 0; i < 64; i++) {
        do board[i] = Math.floor(Math.random() * 6);
        while ((i % 8 >= 2 && board[i] === board[i - 1] && board[i] === board[i - 2]) ||
          (i >= 16 && board[i] === board[i - 8] && board[i] === board[i - 16]));
      }
    } while (!playable());
  }
  deal();

  function drop() {
    for (let col = 0; col < 8; col++) {
      let dest = 56 + col;
      for (let i = dest; i >= 0; i -= 8) {
        if (matched.has(i)) continue;
        board[dest] = board[i];
        falls[dest] = (dest - i) / 8;
        dest -= 8;
      }
      const count = Math.floor(dest / 8) + 1;
      for (; dest >= 0; dest -= 8) {
        board[dest] = Math.floor(Math.random() * 6);
        falls[dest] = count;
      }
    }
  }

  function begin() {
    if (!running) deadline = performance.now() + 60000;
    running = true;
  }

  function choose(i: number) {
    if (selected >= 0 && (Math.abs(selected - i) === 8 ||
        (Math.abs(selected - i) === 1 && (selected >> 3) === (i >> 3)))) {
      pair = [selected, i];
      selected = -1;
      phase = "swap";
      combo = 1;
    } else selected = selected === i ? -1 : i;
  }

  function neighbor(i: number, d: number) {
    const j = i + d;
    return j < 0 || j >= 64 || Math.abs(j % 8 - i % 8) > 1 ? i : j;
  }

  function pointer(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || phase !== "idle") return;
    if (e.type === "pointercancel") {
      anchor = undefined;
      return;
    }
    if (e.type === "pointerdown") {
      begin();
      cursor = -1;
      const col = Math.floor(((e.offsetX - left) / scale - 4) / 44);
      const row = Math.floor(((e.offsetY - top) / scale - 44) / 44);
      if (col < 0 || row < 0 || row >= 8 || col >= 8) return;
      canvas.setPointerCapture(e.pointerId);
      anchor = e;
      origin = row * 8 + col;
    } else if (anchor) {
      const dx = e.clientX - anchor.clientX;
      const dy = e.clientY - anchor.clientY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 15 * scale) {
        selected = origin;
        choose(neighbor(origin, Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 8 * Math.sign(dy)));
        anchor = undefined;
      } else if (e.type === "pointerup") {
        choose(origin);
        anchor = undefined;
      }
    }
  }

  function key(e: KeyboardEvent) {
    const dirs: Record<string, number> = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
    if (e.type !== "keydown" || phase !== "idle" || !(e.code in dirs || e.code === "Space")) return;
    e.preventDefault();
    begin();
    if (cursor < 0) cursor = 27;
    if (e.code === "Space") choose(cursor);
    else cursor = neighbor(cursor, dirs[e.code]);
  }

  function update(dt: number) {
    seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    if (!seconds) return "Time!";
    if (phase === "idle") return;
    progress += dt / (phase === "drop" ? 0.22 : 0.13);
    if (progress < 1) return;
    progress = 0;
    if (phase === "clear") {
      setScore(score += matched.size * 10 * combo++);
      drop();
      phase = "drop";
      return;
    }
    if (phase === "swap" || phase === "return") swap(pair[0], pair[1]);
    matched = matches();
    if (matched.size) phase = "clear";
    else if (phase === "swap") phase = "return";
    else {
      phase = "idle";
      if (!playable()) deal();
    }
  }

  function draw() {
    c.fillStyle = seconds <= 10 ? "#ff647f" : "#fff";
    c.font = "bold 21px system-ui";
    c.fillText(seconds + "s", 180, 21);
    c.fillStyle = "#e5eaff";
    c.font = "bold 16px system-ui";
    c.fillText(!running ? "Tap to start · Swipe to swap" : combo > 1 && phase !== "idle" ?
      "Cascade ×" + (phase === "drop" ? combo - 1 : combo) : "Swipe or tap two neighbors", 180, 419);
    for (let i = 0; i < 64; i++) {
      c.fillStyle = i === selected ? "#687499" : i === cursor ? "#495477" : "#202840";
      c.fillRect(5 + i % 8 * 44, 45 + (i >> 3) * 44, 42, 42);
    }
    c.save();
    c.beginPath();
    c.rect(4, 44, 352, 352);
    c.clip();
    board.forEach((gem, i) => {
      let x = 26 + i % 8 * 44;
      let y = 66 + (i >> 3) * 44;
      if (phase === "drop") y -= 44 * falls[i] * (1 - progress * progress);
      if ((phase === "swap" || phase === "return") && pair.includes(i)) {
        const j = pair[0] === i ? pair[1] : pair[0];
        x += (j % 8 - i % 8) * 44 * progress;
        y += ((j >> 3) - (i >> 3)) * 44 * progress;
      }
      const radius = phase === "clear" && matched.has(i) ? 16 * (1 - progress) : 16;
      c.fillStyle = colors[gem];
      c.beginPath();
      const sides = [4, 32, 3, 6, 5, 4][gem];
      for (let k = 0; k < sides; k++) {
        const angle = (k + (gem === 5 ? 0.5 : 0)) * 2 * Math.PI / sides;
        c.lineTo(x + radius * Math.sin(angle), y - radius * Math.cos(angle));
      }
      c.fill();
      c.fillStyle = "#ffffff88";
      c.fillRect(x - radius * 0.33, y - radius * 0.38, radius * 0.35, radius * 0.24);
    });
    c.restore();
  }

  function stop() {
    if (controls.signal.aborted) return;
    controls.abort();
    cancelAnimationFrame(frame);
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const end = running && update(dt);
    c.fillStyle = "#101426";
    c.fillRect(0, 0, 360, 440);
    draw();
    if (end) {
      stop();
      gameOver(end);
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  const { signal } = controls;
  canvas.addEventListener("pointerdown", pointer, { signal });
  canvas.addEventListener("pointermove", pointer, { signal });
  canvas.addEventListener("pointerup", pointer, { signal });
  canvas.addEventListener("pointercancel", pointer, { signal });
  window.addEventListener("keydown", key, { signal });
  window.addEventListener("keyup", key, { signal });
  tick(last);
  return stop;
};

export default start;
