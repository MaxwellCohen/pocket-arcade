import type { GameMeta, StartGame } from "../types";
import { C, Combo, Fx, backdrop, bar, block, board as boardFrame, hit, hud, rrect, text, tray, well, type Rect } from "../kit";

export const meta: GameMeta = {
  modes: [
    { id: "classic", name: "Classic", desc: "3x3 board. Three in a row wins the round." },
    { id: "big", name: "Big Board", desc: "5x5 board. You need four in a row." },
    { id: "blitz", name: "Blitz", desc: "3x3 with a move timer. Run out and a random cell is played." },
  ],
  howTo: ["Tap a cell to place your X.", "First to win 2 rounds takes the match.", "Win through the golden cell for double points."],
  keys: ["Arrows + Space to place", "1-3 pick power cards", "Click a cell to place X"],
};

const DIFF = {
  easy: { smart: 0.1, losses: 3, cardOnDraw: true, blitz: 5 },
  normal: { smart: 0.42, losses: 2, cardOnDraw: false, blitz: 3.2 },
  hard: { smart: 0.88, losses: 1, cardOnDraw: false, blitz: 2.4 },
};
const WINS = 2;
const TOP = 108; // board top
const TRAY_Y = 474;

const start: StartGame = ({ ctx: c, canvas, w, h, theme, mode, difficulty, setScore, gameOver, isPaused, haptic, random, skin }) => {
  const D = DIFF[difficulty];
  const N = mode === "big" ? 5 : 3, K = mode === "big" ? 4 : 3, blitz = mode === "blitz";
  const modeMult = mode === "classic" ? 1 : 1.5;
  const S = N === 3 ? 108 : 66, R = N === 3 ? 50 : 30, F = S / 108;
  const scale = Math.min(w / 360, h / 540);
  const left = (w - 360 * scale) / 2, top = (h - 540 * scale) / 2;
  const x0 = (360 - N * S) / 2 + S / 2;
  const x = (i: number) => x0 + i % N * S;
  const y = (i: number) => TOP + S / 2 + Math.floor(i / N) * S;
  const lines: number[][] = [];
  for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const er = r + dy * (K - 1), eq = q + dx * (K - 1);
      if (er < 0 || er >= N || eq < 0 || eq >= N) continue;
      lines.push(Array.from({ length: K }, (_, j) => (r + dy * j) * N + q + dx * j));
    }
  }
  const aqua = theme.a, pink = C.bad, gold = C.gold;
  const mark = skin === 1 || skin === 2 ? c.createLinearGradient(-28, -28, 28, 28) : null;
  if (mark) {
    mark.addColorStop(0, "#ffffff");
    mark.addColorStop(.4, skin === 1 ? "#d5e4f4" : "#ffe08a");
    mark.addColorStop(1, skin === 1 ? "#6a8eac" : "#b87412");
  }
  let glitter = 0;
  const fx = new Fx();
  let lastHaptic = 0;
  const buzz = (kind: "tap" | "hit" | "big") => {
    const t = performance.now();
    if (t - lastHaptic < 100) return;
    lastHaptic = t;
    haptic(kind);
  };
  const combo = new Combo(99, 1e9, 1);
  const board = Array<number>(N * N).fill(0);
  const placed = Array<number>(N * N).fill(-1);
  const winner = () => lines.find(l => board[l[0]] && l.every(i => board[i] === board[l[0]]));
  const empty = () => board.flatMap((v, i) => v ? [] : [i]);
  let wins = 0, losses = 0, round = 1, score = 0, bonus = 0;
  let cursor = -1, latest = -1, age = 1, time = 0, frame = 0, last = performance.now(), moveT = D.blitz;
  let phase: "player" | "cpu" | "result" = "player";
  let line: number[] | undefined, burstDone = false;
  const cards = ["Double Move", "Erase", "Block"], icons = ["×2", "✧", "▣"], hues = [gold, C.pink, C.violet];
  let earned = false, selected = -1, locked = -1, extra = false, used = -1;
  /** The cell that doubles a round won through it. */
  let star = Math.floor(random() * N * N);
  let shattered = -1, shatterAge = 1;
  let trayRects: Rect[] = [];
  const cpuMoves = () => empty().filter(i => i !== locked);
  const setPhase = (p: typeof phase) => {
    phase = p;
    if (p === "player") moveT = D.blitz;
  };

  function evaluate(i: number, mark: number): number {
    board[i] = mark;
    const moves = mark === 1 ? cpuMoves() : empty();
    const value = winner() ? 1 + empty().length :
      moves.length ? -Math.max(...moves.map(j => evaluate(j, -mark))) :
        mark === 1 && locked >= 0 && !board[locked] ? evaluate(locked, mark) : 0;
    board[i] = 0;
    return value;
  }

  function canEarn() {
    return difficulty !== "hard" || wins % 2 === 0;
  }

  function play(i: number, mark: number) {
    latest = i;
    placed[i] = time;
    age = 0;
    burstDone = false;
    board[i] = mark;
    line = winner();
    buzz(line ? mark === 1 ? "big" : "hit" : "tap");
    if (!line && board.includes(0)) {
      setPhase(mark === 1 && !extra && cpuMoves().length ? "cpu" : "player");
      extra = false;
      return;
    }
    setPhase("result");
    bonus = 0;
    if (line && mark === 1) {
      wins++;
      combo.hit();
      const streak = combo.count;
      bonus = Math.round(100 * streak * (streak >= 2 ? 2 : 1) * modeMult) * (line.includes(star) ? 2 : 1);
      if (canEarn()) earned = true;
      score += bonus;
      setScore(score);
    } else {
      combo.reset();
      if (line) losses++;
      else if (D.cardOnDraw) earned = true;
    }
  }

  function cpu() {
    const moves = cpuMoves();
    const smart = random() < Math.min(1, D.smart + combo.count * .39 + wins * .06);
    let choices = moves;
    if (N === 3) {
      if (moves.length === 8) {
        if (smart) choices = board[4] ? moves.filter(i => i % 2 === 0) : [4];
      } else {
        const scores = moves.map(i => evaluate(i, -1));
        const best = Math.max(...scores);
        if (smart || best === moves.length) choices = moves.filter((_, i) => scores[i] === best);
      }
    } else {
      const finishing = (mark: number) => moves.filter(m => {
        board[m] = mark;
        const win = !!winner();
        board[m] = 0;
        return win;
      });
      const win = finishing(-1);
      if (win.length) choices = win;
      else if (smart) {
        const block = finishing(1);
        if (block.length) choices = block;
        else {
          const pot = moves.map(m => {
            let s = 0;
            for (const l of lines) {
              if (!l.includes(m)) continue;
              const mine = l.filter(j => board[j] === -1).length, theirs = l.filter(j => board[j] === 1).length;
              if (!theirs) s += (mine + 1) ** 2;
              if (!mine) s += theirs ** 2 * .8;
            }
            return s + (Math.abs(m % N - 2) + Math.abs(Math.floor(m / N) - 2) < 2 ? 1.5 : 0);
          });
          const best = Math.max(...pot);
          choices = moves.filter((_, i) => pot[i] >= best - .01);
        }
      }
    }
    if (!choices.length) {
      setPhase(empty().length ? "player" : "result");
      return;
    }
    play(choices[Math.floor(random() * choices.length)], -1);
  }

  function cardOk(i: number) {
    return earned && phase === "player" && !(i === 1 && !board.includes(-1)) && !(i === 0 && empty().length < 2);
  }

  function select(i: number) {
    if (i < 0 || i > 2 || !cardOk(i)) return;
    selected = selected === i ? -1 : i;
  }

  function choose(i: number) {
    if (phase !== "player" || board[i] !== (selected === 1 ? -1 : 0)) return;
    if (selected >= 0) {
      earned = false;
      used = selected;
      selected = -1;
      buzz("tap");
      fx.pickup(x(i), y(i), cards[used], hues[used]);
      if (used === 1) {
        board[i] = 0;
        shattered = i;
        shatterAge = 0;
        fx.hitStop(.055);
        return;
      }
      if (used === 2) {
        locked = i;
        return;
      }
      extra = true;
    }
    play(i, 1);
  }

  function autoMove() {
    const cells = empty();
    if (!cells.length) return;
    selected = -1;
    fx.popup(180, 80, "TIME!", C.bad, true);
    fx.shake(5);
    play(cells[Math.floor(random() * cells.length)], 1);
  }

  function lineFx() {
    if (line) {
      const a = line[0], b = line[line.length - 1];
      const mx = (x(a) + x(b)) / 2, my = (y(a) + y(b)) / 2;
      const won = bonus > 0;
      fx.impact(mx, my, won ? aqua : pink, won ? 1.5 : 1);
      for (const i of line) fx.burst(x(i), y(i), won ? gold : pink, won ? 24 : 12, 280);
      fx.slowMo(.25);
      fx.banner(won ? "ROUND WON!" : "CPU WINS ROUND", won ? C.good : C.bad, won && line.includes(star) ? "GOLDEN CELL x2" : won && combo.count > 1 ? "FEVER x2" : undefined);
      if (won) {
        fx.popup(mx, my - 40, "+" + bonus, combo.count >= 2 ? C.gold : C.ink, true);
        if (combo.count === 2) fx.flash(C.gold);
      } else fx.flash(C.bad);
    } else {
      fx.burst(x(latest), y(latest), C.warn, 10, 120);
      fx.banner("DRAW", C.warn);
    }
  }

  function drawMark(i: number, p: number, hitCell: boolean, ink: string | CanvasGradient) {
    c.strokeStyle = ink;
    c.shadowColor = typeof ink === "string" ? ink : skin === 1 ? "#d5e4f4" : "#ffe08a";
    c.shadowBlur = p < 1 || hitCell ? 13 : 0;
    c.lineWidth = 8 * F;
    c.lineCap = "round";
    c.beginPath();
    const k = 22 * F;
    if (board[i] === 1) {
      const a = Math.min(1, p * 2) * 2 * k;
      c.moveTo(-k, -k);
      c.lineTo(-k + a, -k + a);
      if (p > .5) {
        c.moveTo(k, -k);
        c.lineTo(k - (p - .5) * 4 * k, -k + (p - .5) * 4 * k);
      }
    } else c.arc(0, 0, 27 * F, -Math.PI / 2, Math.PI * (p * 2 - .5));
    c.stroke();
    c.shadowBlur = 0;
  }

  function draw() {
    backdrop(c, w, h, time, theme, { level: round, pulse: combo.count >= 2 ? 1 : 0 });
    c.save();
    c.translate(left, top);
    c.scale(scale, scale);
    c.save();
    fx.camera(c, 180, 270);
    const done = phase === "result" && age > .2;
    const color = done ? bonus ? aqua : line ? pink : gold : phase === "player" ? aqua : pink;
    if (combo.count >= 2) {
      c.fillStyle = "#ffa42c1a";
      c.fillRect(-20, -20, 400, 580);
    }
    const message = done ? bonus ? "YOU WIN!" : line ? "CPU WINS" : "DRAW" :
      phase === "cpu" ? "CPU'S TURN · O" : selected === 1 ? "TAP AN O TO ERASE" :
        selected === 2 ? "LOCK AN EMPTY CELL" : selected === 0 ? "PLACE TWO XS" :
          used === 0 && latest >= 0 && board[latest] === 1 ? "PLACE ANOTHER X" : "YOUR TURN · X";
    text(c, message, 180, 78, 22, selected >= 0 ? hues[selected] : color, { glow: color });
    if (blitz && phase === "player") {
      bar(c, 60, 94, 240, moveT / D.blitz, moveT < 1 ? C.bad : aqua);
    }
    const edge = N * S / 2 + 6;
    boardFrame(c, 180 - edge, TOP + N * S / 2 - edge, edge * 2, edge * 2, theme, { r: 24 });
    for (let i = 0; i < N * N; i++) {
      const p = Math.min(1, (time - placed[i]) / .2);
      const r = R + Math.sin(p * Math.PI) * 2;
      const hitCell = done && !!line?.includes(i);
      const ink = board[i] === 1 ? aqua : pink;
      c.save();
      c.translate(x(i), y(i));
      if (hitCell) block(c, -r, -r, 2 * r, 2 * r, ink, { r: 17 * F });
      else well(c, -r, -r, 2 * r, 2 * r, 17 * F);
      const ring = i === cursor && phase === "player" ? "#ffffff" : i === locked && !board[i] ? hues[2] :
        selected >= 0 && board[i] === (selected === 1 ? -1 : 0) ? hues[selected] + "96" : "";
      if (ring) {
        rrect(c, -r, -r, 2 * r, 2 * r, 17 * F);
        c.lineWidth = 2.5;
        c.strokeStyle = ring;
        c.stroke();
      }
      if (i === star) {
        rrect(c, -r + 3, -r + 3, 2 * r - 6, 2 * r - 6, 14 * F);
        c.fillStyle = gold + "26";
        c.fill();
        if (!board[i] && i !== locked) text(c, "★", 0, 0, (34 + 3 * Math.sin(time * 3)) * F, gold, { alpha: .75 });
      }
      if (i === locked && !board[i]) text(c, "▣", 0, 0, 30 * F, hues[2]);
      if (i === shattered && shatterAge < .42) {
        c.save();
        c.globalAlpha = 1 - shatterAge / .42;
        c.fillStyle = pink;
        for (let j = 0; j < 16; j++) {
          c.rotate(Math.PI / 8);
          c.fillRect((25 + shatterAge * (70 + j % 3 * 36)) * F, -4, 7 * F, 9 * F);
        }
        c.restore();
      }
      if (board[i]) drawMark(i, p, hitCell, hitCell ? C.night : board[i] === 1 && mark ? mark : ink);
      c.restore();
    }
    if (line && done) {
      const a = line[0], b = line[line.length - 1], p = Math.min(1, (age - .2) * 3.5);
      const zigAmt = 7 * F;
      c.save();
      c.globalCompositeOperation = "lighter";
      c.beginPath();
      c.moveTo(x(a), y(a));
      for (let j = 1; j <= 24; j++) {
        const d = j * p / 24;
        const zig = j % 2 ? Math.sin(j * 37 + time * 31) * zigAmt : 0;
        c.lineTo(x(a) + (x(b) - x(a)) * d + zig, y(a) + (y(b) - y(a)) * d - zig);
      }
      c.strokeStyle = color + "70";
      c.lineWidth = 13;
      c.stroke();
      c.strokeStyle = "#fff";
      c.lineWidth = 3;
      c.stroke();
      c.restore();
    }
    const hint = earned && phase !== "result" ? "POWER CARD READY · TAP ONE TO USE" :
      bonus && done ? "+" + bonus + (combo.count > 1 ? "  ·  FEVER x2" : "") :
        combo.count ? "NEXT WIN x" + (combo.count + 1) : K === 3 ? "THREE IN A ROW" : "FOUR IN A ROW";
    text(c, hint, 180, 452, 13, earned && phase !== "result" ? gold : C.muted);
    fx.drawWorld(c);
    c.restore();
    hud(c, 360, theme, {
      left: "Round " + round,
      center: "Wins " + wins + " / " + WINS,
      lives: { n: D.losses - losses, max: D.losses },
    }, 8 - top / scale);
    trayRects = tray(c, 360, TRAY_Y, theme, cards.map((name, j) => ({
      icon: icons[j],
      label: name,
      color: hues[j],
      active: selected === j,
      disabled: !cardOk(j) && selected !== j,
    })));
    c.restore();
    c.save();
    c.scale(scale, scale);
    fx.drawOverlay(c, w / scale, h / scale);
    c.restore();
  }

  function tick(now: number) {
    if (isPaused()) {
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
      return;
    }
    const elapsed = Math.min(.05, (now - last) / 1000);
    last = now;
    const dt = fx.step(elapsed);
    if (skin === 2) {
      glitter += dt;
      if (glitter > 0.4) {
        glitter = 0;
        const placedX = board.flatMap((v, i) => v === 1 ? [i] : []);
        if (placedX.length) {
          const i = placedX[Math.floor(Math.random() * placedX.length)];
          fx.burst(x(i), y(i), "#fff4c2", 2, 24);
        }
      }
    }
    shatterAge += dt;
    age += dt;
    time += dt;
    fx.danger = D.losses > 1 && D.losses - losses === 1 && phase !== "result" ? .5 : 0;
    if (age >= .2 && !burstDone && phase === "result") {
      burstDone = true;
      lineFx();
    }
    if (blitz && phase === "player") {
      moveT -= dt;
      if (moveT <= 0) autoMove();
    }
    if (phase === "cpu" && age > .48) cpu();
    if (phase === "result" && age > 1.12) {
      if (wins === WINS || losses >= D.losses) {
        cleanup();
        gameOver(wins === WINS ? "Match won!" : "CPU wins the match");
        return;
      }
      board.fill(0);
      latest = locked = selected = used = shattered = -1;
      extra = false;
      line = undefined;
      round++;
      star = Math.floor(random() * N * N);
      bonus = 0;
      setPhase("player");
    }
    draw();
    frame = requestAnimationFrame(tick);
  }

  function tap(e: PointerEvent) {
    e.preventDefault();
    if (!e.isPrimary || isPaused()) return;
    const lx = (e.offsetX - left) / scale, ly = (e.offsetY - top) / scale;
    if (ly >= TRAY_Y - 6) {
      trayRects.forEach((r, i) => { if (hit(r, lx, ly)) select(i); });
      return;
    }
    const col = Math.floor((lx - (x0 - S / 2)) / S);
    const row = Math.floor((ly - TOP) / S);
    if (phase !== "player" || col < 0 || col >= N || row < 0 || row >= N) return;
    cursor = -1;
    choose(row * N + col);
  }
  function key(e: KeyboardEvent) {
    if (isPaused()) return;
    if (!e.repeat && /^[123]$/.test(e.key)) select(Number(e.key) - 1);
    if (phase !== "player" || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) return;
    e.preventDefault();
    if (cursor < 0) cursor = Math.floor(N * N / 2);
    if (e.key === " " && !e.repeat) choose(cursor);
    if (e.key === "ArrowLeft" && cursor % N) cursor--;
    if (e.key === "ArrowRight" && cursor % N !== N - 1) cursor++;
    if (e.key === "ArrowUp" && cursor >= N) cursor -= N;
    if (e.key === "ArrowDown" && cursor < N * (N - 1)) cursor += N;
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
