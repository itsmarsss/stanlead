// The few chrome.* APIs this extension uses, typed by hand so the build needs no new packages.
declare namespace chrome {
  namespace runtime {
    function openOptionsPage(): Promise<void>;
    const lastError: { message?: string } | undefined;
  }
  namespace storage {
    interface Area {
      get(keys: string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    }
    const sync: Area;
  }
  namespace tabs {
    interface Tab { id?: number; url?: string; windowId: number; title?: string }
    function query(q: { active: boolean; currentWindow: boolean }): Promise<Tab[]>;
    function create(p: { url: string }): Promise<Tab>;
  }
  namespace scripting {
    interface Result<T> { result?: T }
    function executeScript<T = unknown>(p: { target: { tabId: number }; files?: string[]; func?: () => T }): Promise<Result<T>[]>;
  }
  namespace permissions {
    function request(p: { origins: string[] }): Promise<boolean>;
    function contains(p: { origins: string[] }): Promise<boolean>;
  }
  namespace sidePanel {
    function open(p: { windowId: number }): Promise<void>;
  }
}
