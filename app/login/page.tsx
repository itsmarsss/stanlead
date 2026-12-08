import type { Metadata } from "next";
import { Login } from "./Login";

// /login: sign in with a phone number and a texted code (D65); dev/docs/04-api-and-events.md § Phone login.
export const metadata: Metadata = { title: "Sign in", description: "Sign in to StanLead with your phone number." };

export default function LoginPage() {
  return <Login />;
}
