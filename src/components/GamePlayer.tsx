import { useEffect, useRef, useState } from "preact/hooks";
import { loadGame } from "../games/registry";

export function GamePlayer({ slug, name, colors }: { slug: string; name: string; colors: [string, string] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [score, setScore] = useState(0);
  const [over, setOver] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    const el = wrap.current!;
    setScore(0);
    setOver(null);
    loadGame(slug).then((start) => {
      if (cancelled) return;
      if (!start) return setMissing(true);
      const canvas = document.createElement("canvas");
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
      cleanup = start({
        ctx,
        canvas,
        w,
        h,
        setScore: (s) => !ended && setScore(s),
        gameOver: (msg) => {
          if (ended) return;
          ended = true;
          setOver(msg ?? "Game over");
        },
      });
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [slug, run]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => setRun((r) => r + 1), 300);
    };
    window.addEventListener("orientationchange", onResize);
    return () => window.removeEventListener("orientationchange", onResize);
  }, []);

  return (
    <div class="player" style={{ "--a": colors[0], "--b": colors[1] }}>
      <div class="bar">
        <a href="/" class="btn" aria-label="Back">←</a>
        <span class="title">{name}</span>
        <span class="score" key={score}>{score}</span>
        <button class="btn" onClick={() => setRun((r) => r + 1)} aria-label="Restart">↻</button>
      </div>
      <div class="stage">
        <div class="canvas-wrap" ref={wrap} />
        {missing && <div class="overlay"><p>Coming soon</p></div>}
        {over && (
          <div class="overlay">
            <div class="panel">
            <p class="big">{over}</p>
            <p class="final">{score}</p>
            <button class="play-again" onClick={() => setRun((r) => r + 1)}>Play again</button>
            <a class="home-link" href="/">All games</a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
