import { useEffect, useRef, useState } from "preact/hooks";
import { loadGame } from "../games/registry";
import type { Difficulty, GameMeta, StartGame } from "../games/types";

const DIFFICULTIES: { id: Difficulty; name: string }[] = [
  { id: "easy", name: "Easy" },
  { id: "normal", name: "Normal" },
  { id: "hard", name: "Hard" },
];

interface Settings {
  mode: string;
  difficulty: Difficulty;
}

const bestKey = (slug: string, s: Settings) => `arcade:best:${slug}:${s.mode}:${s.difficulty}`;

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

function share(name: string, score: number) {
  const text = `I scored ${score.toLocaleString()} in ${name} on Pocket Arcade!`;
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
  const [game, setGame] = useState<{ start: StartGame; meta: GameMeta } | null>(null);
  const [missing, setMissing] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const setPause = (v: boolean) => {
    pausedRef.current = v;
    setPaused(v);
  };

  useEffect(() => {
    let cancelled = false;
    loadGame(slug).then((g) => {
      if (cancelled) return;
      if (!g) return setMissing(true);
      const saved = savedSettings(slug);
      setGame(g);
      setSettings({
        mode: g.meta.modes.some((m) => m.id === saved.mode) ? saved.mode! : g.meta.modes[0].id,
        difficulty: DIFFICULTIES.some((d) => d.id === saved.difficulty) ? saved.difficulty! : "normal",
      });
    });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!playing || !game || !settings) return;
    const el = wrap.current!;
    setScore(0);
    scoreRef.current = 0;
    setOver(null);
    setNewBest(false);
    setPause(false);
    setBest(readBest(slug, settings));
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
      isPaused: () => pausedRef.current,
      setScore: (s) => {
        if (ended) return;
        scoreRef.current = s;
        setScore(s);
      },
      gameOver: (msg) => {
        if (ended) return;
        ended = true;
        setPause(false);
        const prev = readBest(slug, settings);
        if (scoreRef.current > prev) {
          localStorage.setItem(bestKey(slug, settings), String(scoreRef.current));
          setBest(scoreRef.current);
          setNewBest(prev > 0 || scoreRef.current > 0);
          haptic("big");
        }
        setOver(msg ?? "Game over");
      },
    });
    return () => {
      cleanup?.();
      el.replaceChildren();
    };
  }, [playing, run, game]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => setRun((r) => r + 1), 300);
    };
    window.addEventListener("orientationchange", onResize);
    return () => window.removeEventListener("orientationchange", onResize);
  }, []);

  const play = () => {
    if (settings) localStorage.setItem(`arcade:${slug}`, JSON.stringify(settings));
    try {
      const recent: string[] = JSON.parse(localStorage.getItem("arcade:recent") ?? "[]");
      localStorage.setItem("arcade:recent", JSON.stringify([slug, ...recent.filter((s) => s !== slug)].slice(0, 8)));
    } catch {}
    setPlaying(true);
    setRun((r) => r + 1);
  };
  useEffect(() => {
    if (!playing) return;
    const onHide = () => document.hidden && !pausedRef.current && setPause(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", onHide);
    };
  }, [playing]);

  const toMenu = () => {
    setPause(false);
    setPlaying(false);
    setOver(null);
    setScore(0);
  };

  const mode = game?.meta.modes.find((m) => m.id === settings?.mode);
  const modeLabel = settings && game && game.meta.modes.length > 1 ? `${mode?.name} · ` : "";
  const diffLabel = DIFFICULTIES.find((d) => d.id === settings?.difficulty)?.name ?? "";

  return (
    <div class="player" style={{ "--a": colors[0], "--b": colors[1] }}>
      <div class="bar">
        <a href="/" class="btn" aria-label="Back to all games">←</a>
        <span class="title">{name}</span>
        <span class="score" key={score}>{score}</span>
        {playing && !over && (
          <button class="btn" onClick={() => setPause(!paused)} aria-label={paused ? "Resume" : "Pause"}>{paused ? "▶" : "❚❚"}</button>
        )}
        <button class="btn" onClick={() => (playing ? setRun((r) => r + 1) : play())} aria-label="Restart" disabled={!settings}>↻</button>
      </div>
      <div class="stage">
        <div class="canvas-wrap" ref={wrap} />
        {missing && <div class="overlay"><p>Coming soon</p></div>}
        {!playing && game && settings && (
          <div class="sheet-wrap">
            <div class="sheet">
              <div class="sheet-emoji">{emoji}</div>
              <h2 class="sheet-title">{name}</h2>
              {game.meta.howTo.length > 0 && (
                <ul class="howto">
                  {game.meta.howTo.map((l) => <li key={l}>{l}</li>)}
                </ul>
              )}
              {game.meta.modes.length > 1 && (
                <>
                  <p class="label">Mode</p>
                  <div class="chips">
                    {game.meta.modes.map((m) => (
                      <button key={m.id} aria-pressed={m.id === settings.mode} class={`chip ${m.id === settings.mode ? "on" : ""}`} onClick={() => setSettings({ ...settings, mode: m.id })}>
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
                  <button key={d.id} aria-pressed={d.id === settings.difficulty} class={d.id === settings.difficulty ? "on" : ""} onClick={() => setSettings({ ...settings, difficulty: d.id })}>
                    {d.name}
                  </button>
                ))}
              </div>
              {readBest(slug, settings) > 0 && <p class="best-line">Best: {readBest(slug, settings).toLocaleString()}</p>}
              <button class="play-again" onClick={play}>Play</button>
            </div>
          </div>
        )}
        {paused && !over && (
          <div class="overlay" onClick={() => setPause(false)}>
            <div class="panel" onClick={(e) => e.stopPropagation()}>
              <p class="big">Paused</p>
              <p class="run-info">{modeLabel}{diffLabel}</p>
              <button class="play-again" onClick={() => setPause(false)}>Resume</button>
              <div class="panel-links">
                <button class="link-btn" onClick={() => setRun((r) => r + 1)}>Restart</button>
                <button class="link-btn" onClick={toMenu}>Change mode</button>
              </div>
              <a class="home-link" href="/">All games</a>
            </div>
          </div>
        )}
        {over && (
          <div class="overlay">
            <div class="panel">
              <p class="big">{over}</p>
              <p class="final">{score}</p>
              {newBest ? <p class="new-best">★ New best! ★</p> : best > 0 && <p class="run-info">Best: {best.toLocaleString()}</p>}
              <p class="run-info">{modeLabel}{diffLabel}</p>
              <button class="play-again" onClick={() => setRun((r) => r + 1)}>Play again</button>
              <div class="panel-links">
                <button class="link-btn" onClick={toMenu}>Change mode</button>
                <button class="link-btn" onClick={() => share(name, score)}>Share</button>
              </div>
              <a class="home-link" href="/">All games</a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
