// The few chrome.* APIs this extension uses, typed by hand so the build needs no new packages.
declare namespace chrome {
  namespace runtime {
    const id: string;
    function getManifest(): { version: string };
    function openOptionsPage(): Promise<void>;
    const lastError: { message?: string } | undefined;
    interface MessageSender { id?: string; url?: string; tab?: tabs.Tab }
    interface Port {
      name: string;
      postMessage(msg: unknown): void;
      disconnect(): void;
      onMessage: { addListener(cb: (msg: any, port: Port) => void): void };
      onDisconnect: { addListener(cb: (port: Port) => void): void };
    }
    function connect(p: { name: string }): Port;
    const onConnect: { addListener(cb: (port: Port) => void): void };
    function sendMessage<T = unknown>(msg: unknown): Promise<T>;
    const onMessage: { addListener(cb: (msg: any, sender: MessageSender, sendResponse: (r: unknown) => void) => boolean | void): void };
  }
  namespace storage {
    interface Area {
      get(keys: string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    }
    const sync: Area;
    const local: Area;
    const onChanged: { addListener(cb: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void): void };
  }
  namespace tabs {
    interface Tab { id?: number; url?: string; windowId: number; title?: string; status?: string; groupId?: number }
    function query(q: { active?: boolean; currentWindow?: boolean; groupId?: number }): Promise<Tab[]>;
    function create(p: { url: string; active?: boolean; windowId?: number }): Promise<Tab>;
    function get(id: number): Promise<Tab>;
    function update(id: number, p: { url?: string; active?: boolean }): Promise<Tab>;
    function goBack(id: number): Promise<void>;
    function remove(id: number): Promise<void>;
    function group(p: { tabIds: number[]; groupId?: number; createProperties?: { windowId?: number } }): Promise<number>;
    const onUpdated: {
      addListener(cb: (tabId: number, info: { status?: string }, tab: Tab) => void): void;
      removeListener(cb: (tabId: number, info: { status?: string }, tab: Tab) => void): void;
    };
  }
  namespace tabGroups {
    function update(groupId: number, p: { title?: string; color?: string; collapsed?: boolean }): Promise<unknown>;
  }
  namespace windows {
    function getCurrent(): Promise<{ id?: number }>;
  }
  namespace scripting {
    interface Result<T> { result?: T }
    function executeScript<T = unknown, A extends unknown[] = []>(p: { target: { tabId: number }; files?: string[]; func?: (...args: A) => T; args?: A }): Promise<Result<T>[]>;
    interface RegisteredContentScript { id: string; matches?: string[]; js?: string[]; runAt?: "document_start" | "document_end" | "document_idle"; persistAcrossSessions?: boolean }
    function registerContentScripts(s: RegisteredContentScript[]): Promise<void>;
    function unregisterContentScripts(f?: { ids?: string[] }): Promise<void>;
    function getRegisteredContentScripts(f?: { ids?: string[] }): Promise<RegisteredContentScript[]>;
  }
  namespace permissions {
    interface Permissions { origins?: string[]; permissions?: string[] }
    function request(p: Permissions): Promise<boolean>;
    function contains(p: Permissions): Promise<boolean>;
    function remove(p: Permissions): Promise<boolean>;
  }
  namespace sidePanel {
    function open(p: { windowId: number }): Promise<void>;
  }
}

// chrome.debugger (D59). "debugger" is a reserved word, so it's declared under another name and
// exported as "debugger", in its own block: an export list in the block above would hide the rest.
declare namespace chrome {
  namespace _debugger {
    interface Debuggee { tabId?: number }
    function attach(target: Debuggee, version: string): Promise<void>;
    function detach(target: Debuggee): Promise<void>;
    function sendCommand(target: Debuggee, method: string, params?: Record<string, unknown>): Promise<unknown>;
    const onDetach: {
      addListener(cb: (source: Debuggee, reason: string) => void): void;
      removeListener(cb: (source: Debuggee, reason: string) => void): void;
    };
  }
  export { _debugger as debugger };
}
