import type { StartGame } from "../types";

const lines = [
  [0,1,2], [3,4,5], [6,7,8], [0,3,6],
  [1,4,7], [2,5,8], [0,4,8], [2,4,6],
];

const start: StartGame = ({ ctx: c, canvas, w, h, setScore, gameOver }) => {
  const scale = Math.min(w / 360, h / 500);
  const left = (w - 360 * scale) / 2, top = (h - 500 * scale) / 2;
  const aqua = "#55f6de", pink = "#ff7797", gold = "#ffda77";
  const board = Array<number>(9).fill(0);
  const placed = Array<number>(9).fill(-1);
  const x = (i: number) => 72 + i % 3 * 108;
  const y = (i: number) => 152 + Math.floor(i / 3) * 108;
  const winner = () => lines.find(([a,b,d]) => board[a] && board[a] === board[b] && board[b] === board[d]);
  const empty = () => board.flatMap((v, i) => v ? [] : [i]);
  let wins = 0, losses = 0, round = 1, streak = 0, score = 0, bonus = 0;
  let cursor = -1, latest = -1, age = 1, time = 0, frame = 0, last = performance.now();
  let phase: "player" | "cpu" | "result" = "player";
  let line: number[] | undefined;
  const bits: { x: number; y: number; vx: number; vy: number; color: string; life: number }[] = [];
  c.translate(left, top);
  c.scale(scale, scale);
  const bg = c.createRadialGradient(180, 240, 0, 180, 240, 295);
  bg.addColorStop(0, "#283661");
  bg.addColorStop(1, "#0d0f1a");
  const tile = c.createLinearGradient(0, 100, 0, 430);
  tile.addColorStop(0, "#242f50");
  tile.addColorStop(1, "#171d34");
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineCap = "round";

  function evaluate(i: number, mark: number): number {
    board[i] = mark;
    const moves = empty();
    const value = winner() ? 1 + moves.length :
      moves.length ? -Math.max(...moves.map(j => evaluate(j, -mark))) : 0;
    board[i] = 0;
    return value;
  }

  function play(i: number, mark: number) {
    latest = i;
    placed[i] = time;
    age = 0;
    board[i] = mark;
    line = winner();
    if (!line && board.includes(0)) {
      phase = mark === 1 ? "cpu" : "player";
      return;
    }
    phase = "result";
    bonus = 0;
    if (line && mark === 1) {
      wins++;
      bonus = 100 * ++streak;
      score += bonus;
      setScore(score);
    } else {
      streak = 0;
      if (line) losses++;
    }
  }

  function cpu() {
    const moves = empty();
    const smart = Math.random() < .38 + streak * .39 + wins * .06;
    let choices = moves;
    if (moves.length === 8) {
      if (smart) choices = board[4] ? [0, 2, 6, 8] : [4];
    } else {
      const scores = moves.map(i => evaluate(i, -1));
      const best = Math.max(...scores);
      if (smart || best === moves.length) choices = moves.filter((_, i) => scores[i] === best);
    }
    play(choices[Math.floor(Math.random() * choices.length)], -1);
  }

  function burst(i: number, count: number) {
    const colors = bonus ? [gold, aqua, pink, "#a799ff"] : [board[i] === 1 ? aqua : pink];
    for (let n = 0; n < count && bits.length < 155; n++) {
      const speed = 45 + Math.random() * (count > 10 ? 310 : 90);
      const angle = Math.random() * 6.28;
      bits.push({ x: x(i), y: y(i), vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70, life: count > 10 ? 1 : .28, color: colors[n % colors.length] });
    }
  }

  function label(s: string, px: number, py: number, size: number, color = "#f6f9ff") {
    c.font = "800 " + size + "px system-ui";
    c.fillStyle = color;
    c.fillText(s, px, py);
  }

  function draw(dt: number) {
    c.fillStyle = bg;
    c.fillRect(-left / scale, -top / scale, w / scale, h / scale);
    c.fillStyle = "#acbfff55";
    for (let i = 0; i < 54; i++) {
      c.fillRect((i * 137) % 360, (i * 97 + time * (4 + i % 8)) % 500, 1.5, 1.5);
    }
    const done = phase === "result" && age > .2;
    const shake = done && line ? Math.max(0, 1 - (age - .2) * 4) : 0;
    const color = done ? bonus ? aqua : line ? pink : gold : phase === "player" ? aqua : pink;
    c.save();
    c.translate(shake * Math.sin(age * 95) * 5, shake * Math.cos(age * 72) * 4);
    label("YOU  " + wins, 64, 25, 17, aqua);
    label("Round " + round, 180, 25, 15, "#acb9de");
    label(losses + "  CPU", 296, 25, 17, pink);
    const message = done ? bonus ? "You win!" : line ? "CPU wins" : "Draw" :
      phase === "cpu" ? "CPU’s turn · O" : "Your turn · X";
    label(message, 180, 68, 25 + shake * 4, color);
    for (let i = 0; i < 9; i++) {
      const p = Math.min(1, (time - placed[i]) / .2);
      const r = 50 + Math.sin(p * Math.PI) * 2;
      const hit = done && line?.includes(i);
      const ink = board[i] === 1 ? aqua : pink;
      c.save();
      c.translate(x(i), y(i));
      c.beginPath();
      c.roundRect(-r, -r, 2 * r, 2 * r, 17);
      c.fillStyle = hit ? ink + "42" : tile;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = i === cursor && phase === "player" ? "#fff" : hit ? ink : "#ffffff14";
      c.stroke();
      if (board[i]) {
        c.strokeStyle = ink;
        c.shadowColor = ink;
        c.shadowBlur = p < 1 || hit ? 13 : 0;
        c.lineWidth = 8;
        c.beginPath();
        if (board[i] === 1) {
          const a = Math.min(1, p * 2) * 44;
          c.moveTo(-22, -22);
          c.lineTo(-22 + a, -22 + a);
          if (p > .5) {
            c.moveTo(22, -22);
            c.lineTo(22 - (p - .5) * 88, -22 + (p - .5) * 88);
          }
        } else c.arc(0, 0, 27, -Math.PI / 2, Math.PI * (p * 2 - .5));
        c.stroke();
      }
      c.restore();
    }
    if (line && done) {
      const [a,,b] = line, p = Math.min(1, (age - .2) * 3.5);
      c.save();
      c.shadowColor = color;
      c.shadowBlur = 16;
      c.strokeStyle = "#fff";
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(x(a), y(a));
      c.lineTo(x(a) + (x(b) - x(a)) * p, y(a) + (y(b) - y(a)) * p);
      c.stroke();
      c.restore();
    }
    label("First to 2 wins", 180, 452, 16, "#bdc7e5");
    if (bonus && done) label("+" + bonus + "  ·  Streak ×" + streak, 180, 490 - age * 15, 17, gold);
    else label(streak ? "Next win ×" + (streak + 1) : "Three in a row", 180, 478, 14, "#929fc8");
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.x += b.vx * dt;
      b.y += (b.vy += 500 * dt) * dt;
      c.fillStyle = b.color;
      c.globalAlpha = Math.min(1, b.life * 4);
      c.fillRect(b.x, b.y, 4, 7 * Math.cos(12 * b.life + i));
      if ((b.life -= dt) <= 0) bits.splice(i, 1);
    }
    c.restore();
  }

  function tick(now: number) {
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    age += dt;
    time += dt;
    if (age >= .2 && age - dt < .2 && latest >= 0) {
      if (line) for (const i of line) burst(i, bonus ? 42 : 14);
      else burst(latest, 8);
    }
    if (phase === "cpu" && age > .48) cpu();
    if (phase === "result" && age > 1.12) {
      if (wins === 2 || losses === 2) {
        cleanup();
        gameOver(wins === 2 ? "Match won!" : "CPU wins the match");
        return;
      }
      board.fill(0);
      latest = -1;
      line = undefined;
      round++;
      bonus = 0;
      phase = "player";
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    const col = Math.floor(((e.offsetX - left) / scale - 18) / 108);
    const row = Math.floor(((e.offsetY - top) / scale - 98) / 108);
    if (phase !== "player" || col < 0 || col > 2 || row < 0 || row > 2 || board[row*3+col]) return;
    cursor = -1;
    play(row*3+col, 1);
  }
  function key(e: KeyboardEvent) {
    if (phase !== "player" || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(e.key)) return;
    e.preventDefault();
    if (cursor < 0) cursor = 4;
    if (e.key === " " && !e.repeat && !board[cursor]) play(cursor, 1);
    if (e.key === "ArrowLeft" && cursor % 3) cursor--;
    if (e.key === "ArrowRight" && cursor % 3 !== 2) cursor++;
    if (e.key === "ArrowUp" && cursor >= 3) cursor -= 3;
    if (e.key === "ArrowDown" && cursor < 6) cursor += 3;
  }
  function cleanup() {
    cancelAnimationFrame(frame);
    canvas.removeEventListener("pointerdown", tap);
    window.removeEventListener("keydown", key);
  }
  canvas.addEventListener("pointerdown", tap);
  window.addEventListener("keydown", key);
  frame = requestAnimationFrame(tick);
  return cleanup;
};

export default start;
