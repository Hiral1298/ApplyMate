import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Resume",
  description: "Upload the resume ApplyMate uses to match and score jobs.",
};

export default function Layout({ children }: LayoutProps<"/resume">) {
  return children;
}
