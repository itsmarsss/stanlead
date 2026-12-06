import type { Metadata } from "next";
import { Chat } from "./Chat";

// /chat: StanLead's chat (D55) in the web app; dev/docs/06-frontend.md § /chat.
export const metadata: Metadata = { title: "Chat", description: "Ask StanLead for the people who can say yes, the warm path to them and the messages to send." };

export default function ChatPage() {
  return <Chat />;
}
