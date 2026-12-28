import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Profile",
  description: "The roles, level and places ApplyMate looks for jobs for.",
};

export default function Layout({ children }: LayoutProps<"/profile">) {
  return children;
}
