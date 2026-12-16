import type { StartGame } from "../types";

// Placeholder used to verify the harness; a delegate will replace it.
const start: StartGame = ({ ctx, w, h, setScore, gameOver }) => {
  let n = 0;
  const id = setInterval(() => {
    ctx.fillStyle = "#0d0f1a"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff"; ctx.font = "24px sans-serif"; ctx.fillText(String(++n), w / 2, h / 2);
    setScore(n);
    if (n >= 3) gameOver("Test done");
  }, 300);
  return () => clearInterval(id);
};
export default start;
