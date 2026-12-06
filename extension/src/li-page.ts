// LinkedIn Scout's page script (D54): injected by the service worker into the one LinkedIn tab it
// opened, in the visible "StanLead Scout" group. It only defines one function; the worker calls it
// with a command (read, scroll one viewport, or press the page's own "Show more results" / "Next"),
// and li-read.ts's pageCommand refuses anything else. It never types and sends nothing itself.
import { pageCommand, type PageCmd } from "./li-read";

(globalThis as { __stanleadLi?: (cmd: PageCmd) => unknown }).__stanleadLi = (cmd: PageCmd) => pageCommand(document, location.href, window, cmd);
