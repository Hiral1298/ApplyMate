import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Applications",
  description: "Track every job you applied to, with status and follow-up dates.",
};

export default function Layout({ children }: LayoutProps<"/applications">) {
  return children;
}
