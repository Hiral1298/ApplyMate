import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Add a job",
  description: "Paste a job from LinkedIn, Naukri, Bayt or any board and get the same eligibility, trust and match labels.",
};

export default function Layout({ children }: LayoutProps<"/add-job">) {
  return children;
}
