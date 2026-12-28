import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Video Q&A",
  description: "Read the questions in a screen recording and get an AI answer for each, on your own computer.",
};

export default function Layout({ children }: LayoutProps<"/video-qa">) {
  return children;
}
