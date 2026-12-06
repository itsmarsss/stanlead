import type { Metadata } from "next";
import { People } from "./People";

// /people: her goals, leads and personal CRM in one place (D57); dev/docs/06-frontend.md § /people.
export const metadata: Metadata = { title: "People", description: "Your goals, the leads StanLead found, and everyone you know, in one place." };

export default function PeoplePage() {
  return <People />;
}
