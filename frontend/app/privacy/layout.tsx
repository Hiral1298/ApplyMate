import type { Metadata } from "next";

// Public, like /login: Google asks for this link when the app is published.
export const metadata: Metadata = {
  title: "Privacy",
  description: "What ApplyMate stores about you, what it sends to other services, and how to delete it.",
  robots: { index: true, follow: false },
  alternates: { canonical: "/privacy" },
};

export default function Layout({ children }: LayoutProps<"/privacy">) {
  return children;
}
