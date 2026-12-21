// A small copy of the site for the offline oracle: a host that serves only the
// newest build, a browser that opens pages the way ours load, and the real
// `public/sw.js` between them.
import { vi } from "vitest";

export interface Opened {
  /** The page that loaded completely, or null when something was missing. */
  page: string | null;
  /** The build its content came from. */
  build: number;
  picture: boolean;
}

const ORIGIN = "https://arcade.test";
const PICTURES = "https://uezcely97u.ufs.sh";
const loadWorker = import.meta.glob("../../public/sw.js");

type Handler = (event: unknown) => void;
type Worker = { build: number; handlers: Map<string, Handler> };
const urlOf = (request: RequestInfo | URL) =>
  new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url, ORIGIN).href;

export function createSite(slugs: readonly string[]) {
  let build = 1;
  const site = { online: true, picturesBroken: false, deploy: () => void build++, open, close };

  /** What the host serves now; anything from an older build is gone. */
  const files = () => {
    const page = (name: string) => JSON.stringify({ page: name, build, scripts: [`/assets/app-${build}.js`] });
    const served: Record<string, string> = {
      "/": page("home"),
      "/manifest.webmanifest": "{}",
      [`/assets/app-${build}.js`]: "app",
    };
    for (const slug of slugs) {
      served[`/play/${slug}`] = served[`/_pracht/state/${slug}.json`] = page(slug);
      served[`/assets/${slug}-${build}.js`] = slug;
    }
    return served;
  };

  async function network(request: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = new URL(urlOf(request));
    if (!site.online) throw new TypeError("Failed to fetch");
    if (url.origin === PICTURES) {
      const mode = init?.mode ?? (request instanceof Request ? request.mode : "cors");
      // A page may show an opaque picture, but nobody can read or check it.
      const [body, status] = site.picturesBroken ? ["error", 500] as const : ["picture", 200] as const;
      return mode === "no-cors" ? opaque(body) : new Response(body, { status });
    }
    const body = files()[url.pathname];
    return new Response(body ?? "Not found", { status: body === undefined ? 404 : 200 });
  }
  const opaque = (body: string) => Object.defineProperties(new Response(body), { ok: { value: false }, status: { value: 0 } });

  const stores = new Map<string, Map<string, Response>>();
  const search = (store: Map<string, Response>, request: RequestInfo | URL) => store.get(urlOf(request))?.clone();
  const caches = {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        match: async (request: RequestInfo | URL) => search(store, request),
        put: async (request: RequestInfo | URL, response: Response) => void store.set(urlOf(request), response),
        async addAll(requests: string[]) {
          const got = await Promise.all(requests.map(async (r) => [urlOf(r), await network(r)] as const));
          if (got.some(([, response]) => !response.ok)) throw new TypeError("Request failed");
          for (const [url, response] of got) store.set(url, response);
        },
      };
    },
    async match(request: RequestInfo | URL, options?: { cacheName?: string }) {
      for (const [name, store] of stores) {
        const hit = (options?.cacheName ?? name) === name && search(store, request);
        if (hit) return hit;
      }
      return undefined;
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };

  const before = ["self", "caches", "fetch", "location"].map(
    (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  const define = (name: string, value: unknown) =>
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  define("caches", caches);
  define("fetch", network);
  define("location", new URL(ORIGIN));

  /** The worker that controls every page loaded from now on. */
  let active: Worker | null = null;
  /** The worker that controls the page on screen, and the build it loaded from. */
  let control: Worker | null = null;
  let onScreen: number | null = null;

  /**
   * Runs one event and everything the worker asked to wait for. As in a
   * browser, the first answer counts, and an answer that is no response is a
   * network error.
   */
  async function send(to: Worker, type: string, fields: object = {}) {
    const waits: unknown[] = [];
    let answer: Promise<Response | undefined> | undefined;
    try {
      to.handlers.get(type)?.({
        ...fields,
        waitUntil: (work: unknown) => waits.push(work),
        respondWith: (response: Promise<Response | undefined>) => (answer ??= Promise.resolve(response)),
      });
    } catch {
      // An exception in a handler ends the handler only.
    }
    const response = answer && ((await answer.catch(() => undefined)) ?? Response.error());
    const failed = (await Promise.allSettled(waits)).some((wait) => wait.status === "rejected");
    return { response, failed };
  }

  /** Registers the deployed worker, as every page does when it has loaded. */
  async function register() {
    if (active?.build === build) return;
    const next: Worker = { build, handlers: new Map() };
    let skipped = false;
    define("self", {
      BUILD: { id: `build-${build}`, files: Object.keys(files()) },
      addEventListener: (type: string, handler: Handler) => next.handlers.set(type, handler),
      skipWaiting: async () => void (skipped = true),
      clients: { claim: async () => void (control = next) },
    });
    vi.resetModules();
    await loadWorker["../../public/sw.js"]!();
    if ((await send(next, "install")).failed) return;
    // Without `skipWaiting` a new worker waits while the old one has pages.
    if (active && !skipped) return;
    active = next;
    await send(next, "activate");
  }

  /** One request of a page, through the worker in control when it answers. */
  async function request(path: string, mode: string): Promise<Response> {
    const request = Object.defineProperty(new Request(new URL(path, ORIGIN)), "mode", { value: mode });
    const answer = control && (await send(control, "fetch", { request }));
    return answer?.response ?? network(request).catch(() => Response.error());
  }

  /**
   * Opens a game by its address, which loads a new page, or by a link, which
   * keeps the page on screen and its scripts and asks only for the content. A
   * page that fails to load sends the player back to the one before.
   */
  async function open(slug: string, daily: boolean, byLink: boolean): Promise<Opened> {
    const link = byLink && onScreen !== null;
    if (!link) control = active;
    const query = daily ? "?daily=1" : "";
    const response = link
      ? await request(`/_pracht/state/${slug}.json${query}`, "cors")
      : await request(`/play/${slug}${query}`, "navigate");
    const failed: Opened = { page: null, build: 0, picture: false };
    if (!response.ok) return failed;
    const page = JSON.parse(await response.text()) as { page: string; build: number; scripts: string[] };
    const own = link ? onScreen! : page.build;
    for (const script of [...(link ? [] : page.scripts), `/assets/${page.page}-${own}.js`]) {
      if (!(await request(script, "cors")).ok) return failed;
    }
    const picture = await request(`${PICTURES}/f/${page.page}`, "no-cors");
    onScreen = own;
    if (site.online && !link) await register();
    return { page: page.page, build: page.build, picture: (await picture.text()) === "picture" };
  }

  function close() {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete (globalThis as Record<string, unknown>)[name];
    }
  }
  return site;
}
