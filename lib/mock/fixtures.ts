// Reads the recorded mock streams in eval/fixtures/. Used only by the mock routes and tests.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { RunEvent } from "../events";
import type { PublicCard } from "../types";

const dir = () => path.join(process.cwd(), "eval", "fixtures");

export async function loadPhase(phase: 1 | 2): Promise<RunEvent[]> {
  const text = await readFile(path.join(dir(), `demo-phase${phase}.jsonl`), "utf8");
  return text.split("\n").filter(l => l.trim()).map(l => JSON.parse(l) as RunEvent);
}

export async function loadCard(): Promise<PublicCard> {
  return JSON.parse(await readFile(path.join(dir(), "demo-card.json"), "utf8")) as PublicCard;
}
