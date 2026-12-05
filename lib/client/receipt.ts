// Receipt links (06 § Receipts): open the source scrolled to the quote, highlighted, via a
// Chrome text fragment. Pure.
export function receiptUrl(url: string, quote: string): string {
  const words = quote.replace(/\s+/g, " ").trim().split(" ");
  // Only the first 8 words, so quotes that passed the 90% fuzzy match still usually highlight.
  const start = words.slice(0, 8).join(" ").replace(/[.,;:!?]+$/, "");
  const enc = (s: string) => encodeURIComponent(s).replace(/-/g, "%2D");   // '-' must be escaped in fragments
  const base = url.split("#")[0];
  return `${base}#:~:text=${enc(start)}`;
}
