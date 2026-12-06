// Proper browser use for StanLead's own LinkedIn tab (D59): the Chrome DevTools Protocol through
// chrome.debugger, attached to that ONE tab only, for the length of one job. Why: the tab is a
// background tab, and Chrome doesn't render background tabs, so LinkedIn's lazy loading
// (IntersectionObserver, infinite scroll) never fires and a page script's window.scrollBy reads
// only the first screenful. Over CDP:
// - frame(): Page.captureScreenshot. It makes Chrome produce a frame for the hidden tab, which is
//   what runs the page's observers; the latest one is kept (a live view, if anyone shows it).
// - wheel(x, y, dy): a real mouse wheel at a point (the centre of the list's own scroll container).
// - click(x, y): a real left click at a point, which the caller got from the page and checked.
// Every input is paired with a frame (a hidden tab acks input only when it renders) and every
// command has a timeout, so a stuck tab can't hang a job. Chrome injected through an interface, so
// this is tested with fakes in Node.

export interface DebuggerApi {
  attach(target: { tabId: number }, version: string): Promise<void>;
  detach(target: { tabId: number }): Promise<void>;
  sendCommand(target: { tabId: number }, method: string, params?: Record<string, unknown>): Promise<unknown>;
  onDetach: {
    addListener(cb: (source: { tabId?: number }, reason: string) => void): void;
    removeListener(cb: (source: { tabId?: number }, reason: string) => void): void;
  };
}

export const CDP_VERSION = "1.3";
export const CDP_TIMEOUT_MS = 5_000;

export interface CdpTab {
  readonly tabId: number;
  /** Why the session ended ("canceled_by_user" when she pressed Cancel on Chrome's bar), or null while attached. */
  detached(): string | null;
  send<T = unknown>(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<T>;
  /** Makes the tab render one frame; resolves with the screenshot (base64 jpeg) or null if it didn't come. */
  frame(): Promise<string | null>;
  /** The newest frame, for a live view. */
  lastFrame(): string | null;
  wheel(x: number, y: number, dy: number): Promise<void>;
  click(x: number, y: number): Promise<void>;
  detach(): Promise<void>;
}

const timeout = <T>(p: Promise<T>, ms: number, what: string): Promise<T> => new Promise<T>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`${what} timed out`)), ms);
  p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
});

/**
 * Attaches to the tab, or says why not (another debugger, DevTools open on it, no permission).
 * onDetach is called once if the session ends by itself: she pressed Cancel on Chrome's
 * "started debugging this browser" bar, or the tab closed.
 */
export async function attachTab(api: DebuggerApi, tabId: number, onDetach?: (reason: string) => void): Promise<CdpTab | { why: string }> {
  const target = { tabId };
  try { await timeout(api.attach(target, CDP_VERSION), CDP_TIMEOUT_MS, "attaching"); }
  catch (err) { return { why: (err as Error)?.message || "Chrome refused" }; }
  let ended: string | null = null;
  let last: string | null = null;
  const listener = (source: { tabId?: number }, reason: string) => {
    if (source.tabId !== tabId || ended) return;
    ended = reason || "detached";
    api.onDetach.removeListener(listener);
    onDetach?.(ended);
  };
  api.onDetach.addListener(listener);

  const send = <T = unknown>(method: string, params: Record<string, unknown> = {}, ms = CDP_TIMEOUT_MS): Promise<T> =>
    ended ? Promise.reject(new Error(`the debugger is detached (${ended})`)) : timeout(api.sendCommand(target, method, params) as Promise<T>, ms, method);

  const frame = async (): Promise<string | null> => {
    try {
      const r = await send<{ data?: string }>("Page.captureScreenshot", { format: "jpeg", quality: 40, optimizeForSpeed: true });
      if (r?.data) last = r.data;
      return r?.data ?? null;
    } catch { return null; }
  };
  /** An input event, with a frame alongside so the hidden tab handles it. */
  const input = async (params: Record<string, unknown>) => {
    const sent = send("Input.dispatchMouseEvent", params);
    await frame();
    await sent.catch(() => { /* a hidden tab may ack late; the next frame flushes it */ });
  };

  // So the page acts as it does for her: focused, and not frozen.
  await send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await send("Page.setWebLifecycleState", { state: "active" }).catch(() => {});

  return {
    tabId,
    detached: () => ended,
    send,
    frame,
    lastFrame: () => last,
    wheel: (x, y, dy) => input({ type: "mouseWheel", x, y, deltaX: 0, deltaY: dy }),
    async click(x, y) {
      await input({ type: "mouseMoved", x, y });
      await input({ type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
      await input({ type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
    },
    async detach() {
      if (ended) return;
      ended = "done";
      api.onDetach.removeListener(listener);
      await timeout(api.detach(target), CDP_TIMEOUT_MS, "detaching").catch(() => {});
    },
  };
}
