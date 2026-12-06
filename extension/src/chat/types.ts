// The chat's wire contract with StanLead (D55; dev/docs/04-api-and-events.md § Chat), mirrored by
// hand: the extension has no access to the app's lib/.

export type Closeness = 1 | 2 | 3;
export type PersonAction = "save" | "know_well" | "know_bit" | "dismiss";

export interface PersonCard {
  kind: "person"; id: string; name: string; role?: string; org?: string; why?: string; quote?: string;
  sourceUrl?: string; sourceLabel?: string; runId?: string; personId?: string; personKey?: string;
  status?: "lead" | "target" | "near" | "known" | "saved"; actions: PersonAction[];
  /** Their photo (D62): loaded here with no referrer, initials when it fails. */
  photoUrl?: string;
}
export interface PathCard { kind: "path"; id: string; runId: string; pathId: string; nodes: string[]; receipt: string; receiptUrl?: string; why?: string; own?: boolean }
export interface MessagesCard { kind: "messages"; id: string; runId: string; pathId: string; items: { label: string; text: string }[] }
export interface NudgeCard { kind: "nudge"; id: string; name: string; text: string; url: string }
export type Card = PersonCard | PathCard | MessagesCard | NudgeCard;

export type ClientTool = "browse" | "linkedin_mutuals" | "linkedin_sync_connections";
export interface LiTargetArg { runId: string; dId: string; name: string; org?: string; linkedinUrl?: string }

export type ChatEvent =
  | { type: "turn"; turnId: string }
  | { type: "progress"; text: string }
  | { type: "say"; text: string }
  | { type: "client_tool"; callId: string; tool: ClientTool; args: Record<string, unknown> }
  | { type: "card"; card: Card }
  | { type: "reply"; text: string; suggestions?: string[] }
  | { type: "error"; message: string }
  | { type: "done" };

export interface HistoryItem { role: "user" | "assistant"; text: string }

export interface ChatBody {
  owner: string; name?: string; chatId: string; message: string; history: HistoryItem[]; linkedin: boolean;
}

export interface Hello { text: string; cards: NudgeCard[]; suggestions: string[] }

/** One row of the conversation, as the panel shows and stores it. */
export type Item =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "assistant"; text: string; suggestions?: string[]; hello?: string }
  | { id: string; kind: "work"; steps: string[]; state: "working" | "done" | "stopped" | "error" }
  | { id: string; kind: "card"; card: Card; done?: string; error?: string; copied?: number }
  | { id: string; kind: "error"; text: string }
  | { id: string; kind: "perm"; text: string; granted?: boolean };
