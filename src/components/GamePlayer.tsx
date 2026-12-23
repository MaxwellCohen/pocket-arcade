import { looks, progress, recordRun, trophies } from "./trophies";
import { dailyBest, dailyRandom, localDate, streak } from "./daily";
import { mountBoard } from "./board";
import { chase, cheer, runGoals, type Goal } from "./goals";
import { openRecord, readBest, type Settings } from "./record";
import { useEffect, useRef, useState } from "preact/hooks";
import { getGame, loadGame, thumbUrl } from "../games/registry";
import { isMuted, play as sound, setMuted, unlockSound } from "../games/sound";
import type { Difficulty, GameMeta, StartGame } from "../games/types";

const DIFFICULTIES: { id: Difficulty; name: string }[] = [
  { id: "easy", name: "Easy" },
  { id: "normal", name: "Normal" },
  { id: "hard", name: "Hard" },
];

const FINE = "(hover: hover) and (pointer: fine)";

function haptic(kind: "tap" | "hit" | "big") {
  sound(kind === "tap" ? "tap" : "thud");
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
  const [game, setGame] = useState<{ start: StartGame; meta: GameMeta } | null>(null);
  const [missing, setMissing] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const [best, setBest] = useState(0);
  const [newBest, setNewBest] = useState(false);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [over, setOver] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const info = getGame(slug)!;
  const [skin, setSkin] = useState(0);
  const [level, setLevel] = useState(0);
  const [toast, setToast] = useState("");
  const [fine, setFine] = useState(false);
  const [quiet, setQuiet] = useState(false);
  useEffect(() => setQuiet(isMuted()), []);
  const toggleSound = () => {
    setMuted(!isMuted());
    setQuiet(isMuted());
    unlockSound();
  };
  const [side, setSide] = useState(false);
  useEffect(() => setFine(matchMedia(FINE).matches), []);
  const skinKey = `arcade:skin:${slug}`;
  const awards = (p: ReturnType<typeof progress>) => [...p.global, ...trophies(info, p)];
  const unlocked = () => info.unlock.filter(n => progress().best[slug] >= n).length;
  const previous = useRef<boolean[]>([]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2500);
    return () => clearTimeout(timer);
  }, [toast]);
  const [runs, setRuns] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const started = useRef(0);
  const pausedAt = useRef(0);
  type Pause = false | "paused" | "tutorial" | "help";
  const [paused, setPaused] = useState<Pause>(false);
  const pausedRef = useRef<Pause>(false);
  const setPause = (v: Pause) => {
    if (v && !pausedRef.current) pausedAt.current = performance.now();
    if (!v && pausedRef.current) started.current += performance.now() - pausedAt.current;
    pausedRef.current = v;
    setPaused(v);
  };

  useEffect(() => {
    if (paused !== "tutorial") return;
    const timer = setTimeout(() => {
      if (pausedRef.current === "tutorial") setPause(document.hidden ? "paused" : false);
    }, 2600);
    return () => clearTimeout(timer);
  }, [paused]);

  useEffect(() => {
    let cancelled = false;
    loadGame(slug).then((g) => {
      if (cancelled) return;
      if (!g) return setMissing(true);
      const date = new URLSearchParams(location.search).get("daily") === "1" ? localDate() : undefined;
      const saved = date ? {} : savedSettings(slug);
      previous.current = awards(progress()).map(t => t.earned);
      const level = unlocked();
      setLevel(level);
      try {
        const selected = Number(localStorage.getItem(skinKey));
        if (looks[selected] && selected <= level) setSkin(selected);
      } catch {}
      setGame(g);
      setSettings({
        date,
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
    setScore(0);
    scoreRef.current = 0;
    setOver(null);
    setNewBest(false);
    setPause(false);
    started.current = performance.now();
    const key = `arcade:runs:${slug}`;
    let count = runs;
    try {
      count = Number(localStorage.getItem(key)) || 0;
      localStorage.setItem(key, String(count + 1));
    } catch {}
    setRuns(count + 1);
    if (!count && info?.tip && info.gesture) setPause("tutorial");
    if (settings.date) streak(settings.date, true);
    const record = openRecord(slug, settings);
    recordRun(slug, settings.mode, game.meta.modes.map(m => m.id), progress().days);
    setBest(record.before);
    const aims = runGoals(info.unlock, progress().best[slug] ?? 0, record.before);
    setGoals(aims);
    let ended = false, reached = 0;
    const { ctx, canvas, w, h, remove } = mountBoard(wrap.current!, name, info.aspect, (roomBeside, moved) => {
      setSide(roomBeside);
      if (moved && !ended && !pausedRef.current) setPause("paused");
    });
    /** Keeps the score of a run that stops here, for the start sheet too. */
    const keep = () => {
      record.keep(scoreRef.current);
      setBest(readBest(slug, settings));
      setLevel(unlocked());
    };
    document.addEventListener("visibilitychange", keep);
    const cleanup = game.start({
      ctx,
      canvas,
      w,
      h,
      theme: { a: colors[0], b: colors[1] },
      mode: settings.mode,
      difficulty: settings.difficulty,
      haptic,
      isPaused: () => !!pausedRef.current,
      daily: !!settings.date,
      random: settings.date ? dailyRandom(`${settings.date}:${slug}`) : Math.random,
      skin,
      setScore: (s) => {
        if (ended) return;
        scoreRef.current = s;
        setScore(s);
        // Games may jump past several goals at once: cheer for the last one.
        const cheered = reached;
        while (reached < aims.length && s >= aims[reached].at) reached++;
        if (reached > cheered) {
          setToast(cheer(aims[reached - 1]));
          sound("best");
        }
      },
      gameOver: (msg) => {
        if (ended) return;
        ended = true;
        setPause(false);
        setSeconds(Math.floor((performance.now() - started.current) / 1000));
        if (record.finish(scoreRef.current, msg)) {
          setBest(scoreRef.current);
          setNewBest(true);
          haptic("big");
          sound("best");
        } else sound("over");
        const current = awards(progress());
        const earned = current.filter((t, i) => t.earned && !previous.current[i]);
        previous.current = current.map(t => t.earned);
        setLevel(unlocked());
        setToast(earned.map(t => t.name).join(" · "));
        setOver(msg ?? "Game over");
      },
    });
    return () => {
      document.removeEventListener("visibilitychange", keep);
      cleanup?.();
      remove();
      keep();
    };
  }, [playing, run, game]);

  const play = () => {
    unlockSound();
    try {
      if (settings && !settings.date) localStorage.setItem(`arcade:${slug}`, JSON.stringify(settings));
      const recent: string[] = JSON.parse(localStorage.getItem("arcade:recent") ?? "[]");
      localStorage.setItem("arcade:recent", JSON.stringify([slug, ...recent.filter((s) => s !== slug)].slice(0, 8)));
    } catch {}
    setPlaying(true);
    setRun((r) => r + 1);
  };
  useEffect(() => {
    if (!playing) return;
    const onHide = () => document.hidden && !pausedRef.current && setPause("paused");
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", onHide);
    };
  }, [playing]);

  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "Escape" && playing && !over) setPause(pausedRef.current ? false : "paused");
      if (e.key === "Enter" && settings && (!playing || over) &&
          !(e.target instanceof Element && e.target.closest("button, a"))) {
        e.preventDefault();
        play();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [playing, over, settings]);

  const toMenu = () => {
    setPause(false);
    setPlaying(false);
    setOver(null);
    setScore(0);
  };

  const howTo = game && game.meta.howTo.length > 0 && (
    <ul class="howto">
      {game.meta.howTo.map((line) => <li key={line}>{line}</li>)}
    </ul>
  );
  const keys = fine && game?.meta.keys?.length ? (
    <ul class="howto keys" aria-label="Keyboard and mouse">
      {game.meta.keys.map((line) => <li key={line}>{line}</li>)}
    </ul>
  ) : null;
  const date = settings?.date;
  const goal = playing ? chase(goals, score) : null;
  const mode = game?.meta.modes.find((m) => m.id === settings?.mode);
  const modeLabel = settings && game && game.meta.modes.length > 1 ? `${mode?.name} · ` : "";
  const diffLabel = DIFFICULTIES.find((d) => d.id === settings?.difficulty)?.name ?? "";

  return (
    <div class="player" style={{ "--a": colors[0], "--b": colors[1], "--goal": goal?.done ?? 1 }}>
      <div class="bar">
        <a href="/" class="btn" aria-label="Back to all games">←</a>
        <div class="title">
          <h1>{name}</h1>
          {goal?.label && <p class="goal">{goal.label}</p>}
        </div>
        <span class="score" key={score}>{score}</span>
        {!playing && <button class="btn" onClick={toggleSound} aria-label="Sound" aria-pressed={!quiet}>{quiet ? "🔇" : "🔊"}</button>}
        {playing && !over && (
          <>
            <button class="btn" aria-label="How to play" onClick={() => setPause("help")}>?</button>
            <button class="btn" onClick={() => setPause(paused ? false : "paused")} aria-label={paused ? "Resume" : "Pause"}>{paused ? "▶" : "❚❚"}</button>
          </>
        )}
        <button class="btn" onClick={() => (playing ? setRun((r) => r + 1) : play())} aria-label="Restart" disabled={!settings}>↻</button>
      </div>
      <div class="stage">
        <div class="canvas-wrap" ref={wrap} />
        {side && playing && game && (
          <aside class="side" aria-label="How to play">
            <p class="label">How to play</p>
            {howTo}
            {keys && <p class="label">Keyboard & mouse</p>}
            {keys}
            <p class="mode-desc">{modeLabel}{diffLabel}{fine && " · Esc to pause"}</p>
            {best > 0 && <p class="best-line">Best: {best.toLocaleString()}</p>}
          </aside>
        )}
        {missing && <div class="overlay"><p>Coming soon</p></div>}
        {!playing && game && settings && (
          <div class="sheet-wrap">
            <div class="sheet">
              <div class="sheet-info">
              {thumbUrl(slug) && <img class="sheet-shot" src={thumbUrl(slug)!} alt="" width={360} height={450} />}
              {date && <p class="kicker">Daily Challenge · {date}</p>}
              <div class="sheet-emoji">{emoji}</div>
              <h2 class="sheet-title">{name}</h2>
              {howTo}
              {keys}
              </div>
              <div class="sheet-opts">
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
                </>
              )}
              <p class="label">Look</p>
              <div class="seg">
                {looks.map((look, i) => (
                  <button key={look} disabled={i > level} aria-pressed={skin === i} class={skin === i ? "on" : ""} onClick={() => {
                    setSkin(i);
                    try { localStorage.setItem(skinKey, String(i)); } catch {}
                  }}>{look}{i > level && " 🔒"}</button>
                ))}
              </div>
              {level < 2 && <p class="mode-desc">Score {info.unlock.slice(level).map((n, i) => n.toLocaleString() + " for " + looks[level + i + 1]).join(" · ")}</p>}
              <button class="play-again" onClick={play}>Play{fine && <kbd>Enter</kbd>}</button>
              </div>
            </div>
          </div>
        )}
        {paused === "tutorial" && (
          <button class="tutorial" onClick={() => setPause(false)} style={{ backgroundImage: `url(${thumbUrl(slug)})` }}>
            <span class="overlay">
              <span class="panel">
                <svg class={`finger ${info?.gesture}`} aria-hidden="true" viewBox="0 0 64 72">
                  <circle cx="22" cy="14" r="12" fill="var(--a)" opacity=".5" />
                  <path fill="white" stroke="#141729" stroke-width="2" d="M17 39V15a5 5 0 0 1 10 0v15a5 5 0 0 1 10 0v3a5 5 0 0 1 10 0v4a5 5 0 0 1 10 0v10q0 9-8 19H24L5 43q-4-9 5-9Z" />
                </svg>
                {info?.tip}
                {fine && game?.meta.keys?.[0] && <small class="tip-keys">{game.meta.keys[0]}</small>}
              </span>
            </span>
          </button>
        )}
        {(paused === "paused" || paused === "help") && !over && (
          <div class="overlay" onClick={() => setPause(false)}>
            <div class="panel" onClick={(e) => e.stopPropagation()}>
              <p class="big">{paused === "help" ? "How to play" : "Paused"}</p>
              {paused === "help" && howTo}
              {paused === "help" && keys}
              <p class="run-info">{modeLabel}{diffLabel}</p>
              <button class="play-again" onClick={() => setPause(false)}>Resume</button>
              <div class="panel-links">
                <button class="link-btn" onClick={() => setRun((r) => r + 1)}>Restart</button>
                <button class="link-btn" onClick={toggleSound}>Sound {quiet ? "off" : "on"}</button>
                <button class="link-btn" onClick={toMenu}>{date ? "Challenge info" : "Change mode"}</button>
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
              {newBest ? <p class="new-best">★ New best! ★</p> : !date && (
                <p class="run-info">Best: {best.toLocaleString()} · +{(best - score + 1).toLocaleString()} to beat your best</p>
              )}
              {date && <p class="run-info">Today's best: {best.toLocaleString()} · 🔥 {streak(date)} day streak</p>}
              <p class="run-info">Time {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} · Runs played: {runs}</p>
              <p class="run-info">{modeLabel}{diffLabel}</p>
              <button class="play-again" onClick={() => setRun((r) => r + 1)}>Play again</button>
              <div class="panel-links">
                <button class="link-btn" onClick={toMenu}>{date ? "Challenge info" : "Change mode"}</button>
                <button class="link-btn" onClick={() => share(name, score, date)}>Share</button>
              </div>
              <a class="home-link" href="/">All games</a>
            </div>
          </div>
        )}
      </div>
      {/* Last, so that showing it never rebuilds the stage and its canvas. */}
      {toast && <div class="award-toast" role="status">🏆 {toast}</div>}
    </div>
  );
}
