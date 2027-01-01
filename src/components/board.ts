const FRAMED = "(min-width: 768px) and (min-height: 600px)";
const MAX_HEIGHT = 1000;
/** Free width the how-to panel needs on each side of the board. */
const PANEL = 250;

/** The stage inside its padding, and the tallest board it may show. */
function area(stage: HTMLElement) {
  const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(stage);
  const w = stage.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
  const h = stage.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
  const framed = matchMedia(FRAMED).matches;
  return { w, h, framed, top: framed ? Math.min(h, MAX_HEIGHT) : h };
}

/**
 * Puts the canvas of one run in `wrap`. Its playfield keeps the size it starts
 * with, because most games lay themselves out once; when the stage changes, the
 * picture is scaled to fit. A game passed to `relayout` gets a new playfield
 * instead. `onFit` hears each time whether the how-to panel
 * has room beside the board, and whether the board just moved.
 */
export function mountBoard(
  wrap: HTMLElement,
  label: string,
  aspect = 0.66,
  onFit: (roomBeside: boolean, moved: boolean) => void,
) {
  const stage = wrap.parentElement!;
  let room = area(stage);
  let w: number, h: number;
  let resize: ((w: number, h: number) => void) | undefined;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  const ctx = canvas.getContext("2d")!;

  /** Gives the playfield the size of the room. Blanks the canvas. */
  function size() {
    h = room.top;
    w = room.framed ? Math.min(room.w, Math.round(h * aspect)) : room.w;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.scale(dpr, dpr);
  }

  function fit(moved: boolean) {
    const scale = Math.min(room.w / w, room.top / h);
    canvas.style.transform = `scale(${scale})`;
    wrap.style.width = `${w * scale}px`;
    wrap.style.height = `${h * scale}px`;
    onFit(room.framed && (room.w - w * scale) / 2 >= PANEL, moved);
  }
  size();
  fit(false);
  wrap.replaceChildren(canvas);

  const observer = new ResizeObserver(() => {
    const last = room;
    room = area(stage);
    // The first report only repeats the size the board was made for.
    if (room.w === last.w && room.h === last.h) return;
    // Nothing can be laid out in no room: the playfield waits for the next change.
    const relay = room.w > 0 && room.top > 0 ? resize : undefined;
    if (relay) size();
    fit(true);
    relay?.(w, h);
  });
  observer.observe(stage);

  return {
    canvas,
    ctx,
    w: w!,
    h: h!,
    /** Lets this game lay itself out again whenever the stage changes. */
    relayout(game: typeof resize) {
      resize = game;
    },
    remove() {
      observer.disconnect();
      wrap.replaceChildren();
      wrap.style.width = wrap.style.height = "";
    },
  };
}
