// Browser Scout's reader (D52): injected by the service worker into the background tab it opened
// for one saved page, after the page loaded. Reads what the page shows, once; sends nothing. The
// worker picks the result up with a second executeScript call and closes the tab.
import { readVisible } from "./extract";

(globalThis as { __stanleadScoutRead?: unknown }).__stanleadScoutRead = readVisible(document, location.href);
