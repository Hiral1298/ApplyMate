import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./design-system.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001";
const description =
  "Fresh backend and AI jobs open to India, labelled for visa and trust, and matched to your resume.";

export const metadata: Metadata = {
  // Share previews need absolute image URLs. Set NEXT_PUBLIC_SITE_URL when the app has a public address.
  metadataBase: new URL(siteUrl),
  title: { default: "ApplyMate — Jobs for India and worldwide", template: "%s · ApplyMate" },
  description,
  applicationName: "ApplyMate",
  keywords: ["jobs", "India", "remote jobs", "visa sponsorship", "Node.js", "TypeScript", "backend", "AI"],
  // Personal, single-user tool: keep it out of search engines.
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
  appleWebApp: { title: "ApplyMate", capable: true, statusBarStyle: "default" },
  // Share titles and descriptions come from each page; images come from opengraph-image.png and twitter-image.png.
  openGraph: { type: "website", siteName: "ApplyMate", locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8f3" },
    { media: "(prefers-color-scheme: dark)", color: "#17231f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
