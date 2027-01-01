// Opens the real GamePlayer in happy-dom and works it like a person would.
// happy-dom has no layout, so the few sizes the player reads come from
// `layout`, which restates the rules for `.player`, `.stage` and
// `.canvas-wrap` in src/styles.css.
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { Window } from "happy-dom";
import { vi } from "vitest";
import { GamePlayer } from "../../src/components/GamePlayer";
import { loadGame } from "../../src/games/registry";
import { runs } from "./scripted-game";

export interface Size {
  w: number;
  h: number;
}

const BAR = 62;

/** The stage's size and padding in a window of this size (src/styles.css). */
export function layout(view: Size) {
  const framed = view.w >= 768 && view.h >= 600;
  return { framed, w: framed ? view.w : Math.min(view.w, 480), h: view.h - BAR, padding: framed ? 20 : 0 };
}

/** The part of the stage inside its padding: the area a game may use. */
export function area(view: Size) {
  const { framed, w, h, padding } = layout(view);
  return { framed, w: w - 2 * padding, h: h - 2 * padding };
}

export async function openPlayer(options: {
  slug: string;
  view: Size;
  touch: boolean;
  storage: Storage;
  daily?: boolean;
}) {
  let view = options.view;
  const window = new Window({ url: `https://arcade.test/play/${options.slug}${options.daily ? "?daily=1" : ""}` });
  const { document } = window;
  const observers = new Set<{ run: () => void }>();

  class ResizeObserver {
    #seen = new Map<Element, string>();
    #entry;
    constructor(callback: () => void) {
      // A browser reports each target once at first, then when its box changes.
      this.#entry = {
        run: () => {
          let changed = false;
          for (const [el, seen] of this.#seen) {
            const box = area(view);
            const now = el.classList.contains("stage") ? `${box.w}x${box.h}` : `${el.clientWidth}x${el.clientHeight}`;
            if (now !== seen) changed = true;
            this.#seen.set(el, now);
          }
          if (changed) callback();
        },
      };
      observers.add(this.#entry);
    }
    observe(el: Element) {
      this.#seen.set(el, "");
    }
    unobserve(el: Element) {
      this.#seen.delete(el);
    }
    disconnect() {
      this.#seen.clear();
      observers.delete(this.#entry);
    }
  }

  const px = (value: string) => (value.endsWith("px") ? parseFloat(value) : null);
  const measure = (side: "w" | "h", style: "width" | "height") => ({
    configurable: true,
    get(this: HTMLElement) {
      const stage = layout(view);
      if (this.classList.contains("stage")) return stage[side];
      if (this.classList.contains("canvas-wrap")) return Math.round(px(this.style[style]) ?? (stage.framed ? 0 : stage[side]));
      return 0;
    },
  });
  Object.defineProperties(window.HTMLElement.prototype, {
    clientWidth: measure("w", "width"),
    clientHeight: measure("h", "height"),
  });
  // Each canvas has one context, which remembers how far it is scaled.
  const contexts = new WeakMap<object, { zoom: Size; scale(x: number, y: number): void }>();
  Object.defineProperty(window.HTMLCanvasElement.prototype, "getContext", {
    value(this: object) {
      const context = contexts.get(this) ?? {
        zoom: { w: 1, h: 1 },
        scale(x: number, y: number) {
          this.zoom = { w: this.zoom.w * x, h: this.zoom.h * y };
        },
      };
      contexts.set(this, context);
      return context;
    },
  });

  // Setting a canvas's size, even to the same value, resets its context.
  for (const side of ["width", "height"] as const) {
    Object.defineProperty(window.HTMLCanvasElement.prototype, side, {
      configurable: true,
      get(this: HTMLElement) {
        return Number(this.getAttribute(side));
      },
      set(this: HTMLElement, value: number) {
        this.setAttribute(side, String(value));
        const context = contexts.get(this);
        if (context) context.zoom = { w: 1, h: 1 };
      },
    });
  }

  let hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 2 });

  const globals: Record<string, PropertyDescriptor> = {
    window: { value: window },
    document: { value: document },
    location: { value: window.location },
    navigator: { value: {} },
    Element: { value: window.Element },
    localStorage: { value: options.storage },
    ResizeObserver: { value: ResizeObserver },
    innerWidth: { get: () => view.w },
    innerHeight: { get: () => view.h },
    matchMedia: {
      value: (query: string) => ({
        matches: query.includes("pointer") ? !options.touch : layout(view).framed,
      }),
    },
    getComputedStyle: {
      value: () => {
        const padding = `${layout(view).padding}px`;
        return { paddingLeft: padding, paddingRight: padding, paddingTop: padding, paddingBottom: padding };
      },
    },
  };
  const before = Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  for (const [name, descriptor] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });
  }
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  runs.length = 0;

  const root = document.createElement("main") as unknown as HTMLElement;
  document.body.append(root as never);
  const layoutChanged = () => act(() => observers.forEach((o) => o.run()));
  const emit = (target: { dispatchEvent(e: never): unknown }, type: string) =>
    target.dispatchEvent(new window.Event(type) as never);

  await act(() =>
    render(h(GamePlayer, { slug: options.slug, name: "Scripted", emoji: "🎬", colors: ["#111", "#222"] }), root),
  );
  // The page loads its game after it mounts.
  await act(async () => void (await loadGame(options.slug)));

  const buttons = () => [...root.querySelectorAll("button")];
  const text = (selector: string) => root.querySelector(selector)?.textContent ?? null;

  return {
    text,
    /** Presses the button with this label or caption, if it is on screen. */
    async press(name: string) {
      const button = buttons().find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name);
      if (!button) return false;
      await act(() => button.click());
      await layoutChanged();
      return true;
    },
    enabled: (name: string) => buttons().some((b) => b.textContent?.startsWith(name) && !b.disabled),
    /** Lets the running game act, unless it is paused or over. */
    async game(play: (api: (typeof runs)[number]["api"]) => void) {
      const { api } = runs.at(-1)!;
      if (!api.isPaused()) await act(() => play(api));
    },
    /** Resizes the window or turns the phone, with the events a browser sends. */
    async resize(next: Size) {
      const turned = options.touch && view.w > view.h !== next.w > next.h;
      view = next;
      await act(() => {
        if (turned) emit(window, "orientationchange");
        emit(window, "resize");
      });
      await layoutChanged();
      // Longer than any settling delay, shorter than the tutorial.
      await act(() => void vi.advanceTimersByTime(500));
    },
    leave: () => act(() => render(null, root)),
    /** Looks at another tab and comes back. */
    async switchTab() {
      for (const away of [true, false]) {
        hidden = away;
        await act(() => void emit(document, "visibilitychange"));
      }
    },
    /** Closes the tab: the page is told, but nothing unmounts. */
    async closeTab() {
      hidden = true;
      await act(() => {
        emit(document, "visibilitychange");
        emit(window, "pagehide");
      });
    },
    /** What the last run left behind on the page. */
    leftovers() {
      const wrap = root.querySelector<HTMLElement>(".canvas-wrap")!;
      return { canvas: wrap.childElementCount, size: wrap.style.width + wrap.style.height, watching: observers.size };
    },
    /** What the screen shows of the board and the run. */
    screen() {
      const canvas = root.querySelector("canvas");
      const wrap = root.querySelector<HTMLElement>(".canvas-wrap")!;
      const scale = Number(canvas?.style.transform.match(/^scale\((.+)\)$/)?.[1] ?? 1);
      return {
        board: canvas && { w: parseFloat(canvas.style.width) * scale, h: parseFloat(canvas.style.height) * scale },
        frame: {
          w: px(wrap.style.width) ?? wrap.clientWidth,
          h: px(wrap.style.height) ?? wrap.clientHeight,
        },
        score: text(".score"),
        dialog: text(".panel .big"),
        help: !!root.querySelector("aside"),
        name: canvas && `${canvas.getAttribute("role")}: ${canvas.getAttribute("aria-label")}`,
      };
    },
    async close() {
      await act(() => render(null, root));
      vi.useRealTimers();
      for (const [name, descriptor] of before) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete (globalThis as Record<string, unknown>)[name];
      }
      await window.happyDOM.close();
    },
  };
}
