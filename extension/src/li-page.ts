// LinkedIn Scout's page script (D54): injected by the service worker into the one LinkedIn tab it
// opened, in the visible "StanLead Scout" group. It only defines functions; the worker calls them
// with a command (read, measure the list, scroll it, locate or press the page's own "Show more
// results" / "Next"), and li-read.ts's pageCommand refuses anything else. It never types and sends nothing itself.
// D56: __stanleadLiNet reads a people search's cards for her graph (li-net.ts); it only reads.
import { pageCommand, type PageCmd } from "./li-read";
import { networkRead } from "./li-net";

(globalThis as { __stanleadLi?: (cmd: PageCmd) => unknown }).__stanleadLi = (cmd: PageCmd) => pageCommand(document, location.href, window, cmd);
(globalThis as { __stanleadLiNet?: () => unknown }).__stanleadLiNet = () => networkRead(document, location.href);
