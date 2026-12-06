// Injected into the active tab only when the user clicks Save (activeTab). Reads the page once
// and leaves the result where the popup's second executeScript call picks it up. Sends nothing.
import { extractPage } from "./extract";

(globalThis as { __stanleadRead?: unknown }).__stanleadRead = extractPage(document, location.href);
