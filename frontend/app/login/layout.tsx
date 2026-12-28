import type { Metadata } from "next";

const description =
  "Fresh jobs from public job boards, labelled for where you can apply and for scams, and scored against your resume with AI. Free, sign up with Google.";

// The public landing page: the only page search engines may show (the rest of
// the app is private and stays noindex, see app/layout.tsx).
export const metadata: Metadata = {
  title: "Log in or sign up",
  description,
  robots: { index: true, follow: false },
  alternates: { canonical: "/login" },
  openGraph: { title: "ApplyMate: jobs you can actually get, matched to your resume", description, url: "/login" },
  twitter: { title: "ApplyMate: jobs you can actually get, matched to your resume", description },
};

export default function Layout({ children }: LayoutProps<"/login">) {
  return children;
}
