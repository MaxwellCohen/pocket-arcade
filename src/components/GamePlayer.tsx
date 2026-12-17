import { looks, progress, recordRun, trophies } from "./trophies";
import { dailyBest, dailyKey, dailyRandom, localDate, streak } from "./daily";
import { useRef } from "preact/hooks";
import { useSignal, useSignalEffect } from "@preact/signals";
import { getGame, loadGame, thumbUrl } from "../games/registry";
import type { Difficulty, GameMeta, StartGame } from "../games/types";

const DIFFICULTIES: { id: Difficulty; name: string }[] = [
  { id: "easy", name: "Easy" },
  { id: "normal", name: "Normal" },
  { id: "hard", name: "Hard" },
];

interface Settings {
  mode: string;
  difficulty: Difficulty;
  date?: string;
}

const bestKey = (slug: string, s: Settings) => s.date ? dailyKey(s.date, slug) : `arcade:best:${slug}:${s.mode}:${s.difficulty}`;

export function readBest(slug: string, s: Settings): number {
  try {
    return Number(localStorage.getItem(bestKey(slug, s))) || 0;
  } catch {
    return 0;
  }
}

function haptic(kind: "tap" | "hit" | "big") {
  try {
    navigator.vibrate?.(kind === "tap" ? 8 : kind === "hit" ? 20 : [30, 40, 60]);
  } catch {}
}

function savedSettings(slug: string): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(`arcade:${slug}`) ?? "{}");
  } catch {
    return {};
  }
}

function share(name: string, score: number, date?: string) {
  const text = date ? `Pocket Arcade Daily ${date} · ${name} · ${score.toLocaleString()} 🔥${streak(date)}` : `I scored ${score.toLocaleString()} in ${name} on Pocket Arcade!`;
  const url = location.href;
  if (navigator.share) navigator.share({ title: name, text, url }).catch(() => {});
  else navigator.clipboard?.writeText(`${text} ${url}`).catch(() => {});
}

export function GamePlayer({
  slug,
  name,
  emoji,
  colors,
}: {
  slug: string;
  name: string;
  emoji: string;
  colors: [string, string];
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const gameSig = useSignal<{ start: StartGame; meta: GameMeta } | null>(null);
  const missing = useSignal(false);
  const settingsSig = useSignal<Settings | null>(null);
  const playing = useSignal(false);
  const score = useSignal(0);
  const best = useSignal(0);
  const newBest = useSignal(false);
  const over = useSignal<string | null>(null);
  const run = useSignal(0);
  const info = getGame(slug)!;
  const skin = useSignal(0);
  const level = useSignal(0);
  const toast = useSignal("");
  const skinKey = `arcade:skin:${slug}`;
  const awards = (p: ReturnType<typeof progress>) => [...p.global, ...trophies(info, p)];
  const previous = useRef<boolean[]>([]);
  useSignalEffect(() => {
    if (!toast.value) return;
    const timer = setTimeout(() => { toast.value = ""; }, 2500);
    return () => clearTimeout(timer);
  });
  const runs = useSignal(0);
  const seconds = useSignal(0);
  const started = useRef(0);
  const pausedAt = useRef(0);
  type Pause = false | "paused" | "tutorial" | "help";
  const paused = useSignal<Pause>(false);
  const setPause = (v: Pause) => {
    const cur = paused.peek();
    if (v && !cur) pausedAt.current = performance.now();
    if (!v && cur) started.current += performance.now() - pausedAt.current;
    paused.value = v;
  };

  useSignalEffect(() => {
    if (paused.value !== "tutorial") return;
    const timer = setTimeout(() => {
      if (paused.peek() === "tutorial") setPause(document.hidden ? "paused" : false);
    }, 2600);
    return () => clearTimeout(timer);
  });

  useSignalEffect(() => {
    let cancelled = false;
    loadGame(slug).then((g) => {
      if (cancelled) return;
      if (!g) return void (missing.value = true);
      const date = new URLSearchParams(location.search).get("daily") === "1" ? localDate() : undefined;
      const saved = date ? {} : savedSettings(slug);
      const data = progress();
      previous.current = awards(data).map(t => t.earned);
      const unlocked = info.unlock.filter(n => data.best[slug] >= n).length;
      level.value = unlocked;
      try {
        const selected = Number(localStorage.getItem(skinKey));
        if (looks[selected] && selected <= unlocked) skin.value = selected;
      } catch {}
      gameSig.value = g;
      settingsSig.value = {
        date,
        mode: g.meta.modes.some((m) => m.id === saved.mode) ? saved.mode! : g.meta.modes[0].id,
        difficulty: DIFFICULTIES.some((d) => d.id === saved.difficulty) ? saved.difficulty! : "normal",
      };
    });
    return () => {
      cancelled = true;
    };
  });

  useSignalEffect(() => {
    const game = gameSig.value;
    const settings = settingsSig.peek();
    run.value;
    if (!playing.value || !game || !settings) return;
    const el = wrap.current!;
    score.value = 0;
    over.value = null;
    newBest.value = false;
    setPause(false);
    started.current = performance.now();
    const key = `arcade:runs:${slug}`;
    let count = runs.peek();
    try {
      count = Number(localStorage.getItem(key)) || 0;
      localStorage.setItem(key, String(count + 1));
    } catch {}
    runs.value = count + 1;
    if (!count && info?.tip && info.gesture) setPause("tutorial");
    if (settings.date) {
      streak(settings.date, true);
      try {
        const key = bestKey(slug, settings);
        if (localStorage.getItem(key) === null) localStorage.setItem(key, "0");
      } catch {}
    }
    recordRun(slug, settings.mode, game.meta.modes.map(m => m.id), progress().days);
    best.value = readBest(slug, settings);
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", name);
    const w = el.clientWidth;
    const h = el.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    el.replaceChildren(canvas);
    const ctx = canvas.getContext("2d")!;
    ctx.scale(dpr, dpr);
    let ended = false;
    const cleanup = game.start({
      ctx,
      canvas,
      w,
      h,
      theme: { a: colors[0], b: colors[1] },
      mode: settings.mode,
      difficulty: settings.difficulty,
      haptic,
      isPaused: () => !!paused.peek(),
      daily: !!settings.date,
      random: settings.date ? dailyRandom(`${settings.date}:${slug}`) : Math.random,
      skin: skin.peek(),
      setScore: (s) => {
        if (ended) return;
        score.value = s;
      },
      gameOver: (msg) => {
        if (ended) return;
        ended = true;
        setPause(false);
        seconds.value = Math.floor((performance.now() - started.current) / 1000);
        const prev = readBest(slug, settings);
        const final = score.peek();
        if (final > prev) {
          try { localStorage.setItem(bestKey(slug, settings), String(final)); } catch {}
          best.value = final;
          newBest.value = prev > 0 || final > 0;
          haptic("big");
        }
        if (settings.difficulty === "hard" && /^(Match won!|You win!|All 33 pairs!|(?:All fields|Field) cleared!|All levels clear!|Solved in |Cleared in |Board filled!|2000 m in )/.test(msg ?? "")) {
          try { localStorage.setItem("arcade:hardWin", "1"); } catch {}
        }
        const data = progress();
        const current = awards(data);
        const earned = current.filter((t, i) => t.earned && !previous.current[i]);
        previous.current = current.map(t => t.earned);
        level.value = info.unlock.filter(n => data.best[slug] >= n).length;
        toast.value = earned.map(t => t.name).join(" · ");
        over.value = msg ?? "Game over";
      },
    });
    return () => {
      cleanup?.();
      el.replaceChildren();
    };
  });

  useSignalEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => run.value++, 300);
    };
    window.addEventListener("orientationchange", onResize);
    return () => window.removeEventListener("orientationchange", onResize);
  });

  const play = () => {
    const settings = settingsSig.value;
    try {
      if (settings && !settings.date) localStorage.setItem(`arcade:${slug}`, JSON.stringify(settings));
      const recent: string[] = JSON.parse(localStorage.getItem("arcade:recent") ?? "[]");
      localStorage.setItem("arcade:recent", JSON.stringify([slug, ...recent.filter((s) => s !== slug)].slice(0, 8)));
    } catch {}
    playing.value = true;
    run.value++;
  };
  useSignalEffect(() => {
    if (!playing.value) return;
    const onHide = () => document.hidden && !paused.peek() && setPause("paused");
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", onHide);
    };
  });

  useSignalEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "Escape" && playing.value && !over.value) setPause(paused.value ? false : "paused");
      if (e.key === "Enter" && settingsSig.value && (!playing.value || over.value) &&
          !(e.target instanceof Element && e.target.closest("button, a"))) {
        e.preventDefault();
        play();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });

  const toMenu = () => {
    setPause(false);
    playing.value = false;
    over.value = null;
    score.value = 0;
  };

  const game = gameSig.value;
  const settings = settingsSig.value;

  const howTo = game && game.meta.howTo.length > 0 && (
    <ul class="howto">
      {game.meta.howTo.map((line) => <li key={line}>{line}</li>)}
    </ul>
  );
  const date = settings?.date;
  const mode = game?.meta.modes.find((m) => m.id === settings?.mode);
  const modeLabel = settings && game && game.meta.modes.length > 1 ? `${mode?.name} · ` : "";
  const diffLabel = DIFFICULTIES.find((d) => d.id === settings?.difficulty)?.name ?? "";

  return (
    <div class="player" style={{ "--a": colors[0], "--b": colors[1] }}>
      {toast.value && <div class="award-toast" role="status">🏆 {toast}</div>}
      <div class="bar">
        <a href="/" class="btn" aria-label="Back to all games">←</a>
        <h1 class="title">{name}</h1>
        <span class="score" key={score.value}>{score}</span>
        {playing.value && !over.value && (
          <>
            <button class="btn" aria-label="How to play" onClick={() => setPause("help")}>?</button>
            <button class="btn" onClick={() => setPause(paused.value ? false : "paused")} aria-label={paused.value ? "Resume" : "Pause"}>{paused.value ? "▶" : "❚❚"}</button>
          </>
        )}
        <button class="btn" onClick={() => (playing.value ? run.value++ : play())} aria-label="Restart" disabled={!settings}>↻</button>
      </div>
      <div class="stage">
        <div class="canvas-wrap" ref={wrap} />
        {missing.value && <div class="overlay"><p>Coming soon</p></div>}
        {!playing.value && game && settings && (
          <div class="sheet-wrap">
            <div class="sheet">
              {date && <p class="kicker">Daily Challenge · {date}</p>}
              <div class="sheet-emoji">{emoji}</div>
              <h2 class="sheet-title">{name}</h2>
              {howTo}
              {date ? (
                <>
                  <p class="mode-desc">Everyone gets the same layout today. Replay to beat your score.</p>
                  <p class="best-line">{dailyBest(date, slug)}</p>
                </>
              ) : (
                <>
                  {game.meta.modes.length > 1 && (
                    <>
                      <p class="label">Mode</p>
                      <div class="chips">
                        {game.meta.modes.map((m) => (
                          <button key={m.id} aria-pressed={m.id === settings.mode} class={`chip ${m.id === settings.mode ? "on" : ""}`} onClick={() => settingsSig.value = { ...settings, mode: m.id }}>
                            {m.name}
                          </button>
                        ))}
                      </div>
                      {mode?.desc && <p class="mode-desc">{mode.desc}</p>}
                    </>
                  )}
                  <p class="label">Difficulty</p>
                  <div class="seg">
                    {DIFFICULTIES.map((d) => (
                      <button key={d.id} aria-pressed={d.id === settings.difficulty} class={d.id === settings.difficulty ? "on" : ""} onClick={() => settingsSig.value = { ...settings, difficulty: d.id }}>
                        {d.name}
                      </button>
                    ))}
                  </div>
                  {readBest(slug, settings) > 0 && <p class="best-line">Best: {readBest(slug, settings).toLocaleString()}</p>}
                </>
              )}
              <p class="label">Look</p>
              <div class="seg">
                {looks.map((look, i) => (
                  <button key={look} disabled={i > level.value} aria-pressed={skin.value === i} class={skin.value === i ? "on" : ""} onClick={() => {
                    skin.value = i;
                    try { localStorage.setItem(skinKey, String(i)); } catch {}
                  }}>{look}{i > level.value && " 🔒"}</button>
                ))}
              </div>
              {level.value < 2 && <p class="mode-desc">Score {info.unlock.slice(level.value).map((n, i) => n.toLocaleString() + " for " + looks[level.value + i + 1]).join(" · ")}</p>}
              <button class="play-again" onClick={play}>Play</button>
            </div>
          </div>
        )}
        {paused.value === "tutorial" && (
          <button class="tutorial" onClick={() => setPause(false)} style={{ backgroundImage: `url(${thumbUrl(slug)})` }}>
            <span class="overlay">
              <span class="panel">
                <svg class={`finger ${info?.gesture}`} aria-hidden="true" viewBox="0 0 64 72">
                  <circle cx="22" cy="14" r="12" fill="var(--a)" opacity=".5" />
                  <path fill="white" stroke="#141729" stroke-width="2" d="M17 39V15a5 5 0 0 1 10 0v15a5 5 0 0 1 10 0v3a5 5 0 0 1 10 0v4a5 5 0 0 1 10 0v10q0 9-8 19H24L5 43q-4-9 5-9Z" />
                </svg>
                {info?.tip}
              </span>
            </span>
          </button>
        )}
        {(paused.value === "paused" || paused.value === "help") && !over.value && (
          <div class="overlay" onClick={() => setPause(false)}>
            <div class="panel" onClick={(e) => e.stopPropagation()}>
              <p class="big">{paused.value === "help" ? "How to play" : "Paused"}</p>
              {paused.value === "help" && howTo}
              <p class="run-info">{modeLabel}{diffLabel}</p>
              <button class="play-again" onClick={() => setPause(false)}>Resume</button>
              <div class="panel-links">
                <button class="link-btn" onClick={() => run.value++}>Restart</button>
                <button class="link-btn" onClick={toMenu}>{date ? "Challenge info" : "Change mode"}</button>
              </div>
              <a class="home-link" href="/">All games</a>
            </div>
          </div>
        )}
        {over.value && (
          <div class="overlay">
            <div class="panel">
              <p class="big">{over}</p>
              <p class="final">{score}</p>
              {newBest.value ? <p class="new-best">★ New best! ★</p> : !date && (
                <p class="run-info">Best: {best.value.toLocaleString()} · +{(best.value - score.value + 1).toLocaleString()} to beat your best</p>
              )}
              {date && <p class="run-info">Today's best: {best.value.toLocaleString()} · 🔥 {streak(date)} day streak</p>}
              <p class="run-info">Time {Math.floor(seconds.value / 60)}:{String(seconds.value % 60).padStart(2, "0")} · Runs played: {runs}</p>
              <p class="run-info">{modeLabel}{diffLabel}</p>
              <button class="play-again" onClick={() => run.value++}>Play again</button>
              <div class="panel-links">
                <button class="link-btn" onClick={toMenu}>{date ? "Challenge info" : "Change mode"}</button>
                <button class="link-btn" onClick={() => share(name, score.value, date)}>Share</button>
              </div>
              <a class="home-link" href="/">All games</a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
