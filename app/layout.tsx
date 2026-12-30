import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tech & AI Hiring Radar",
  description: "Local-first job discovery from public hiring feeds. Rule-based detection — no LLM, no cloud, no mock data.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-brand-500 selection:text-white">
        {children}
      </body>
    </html>
  );
}
