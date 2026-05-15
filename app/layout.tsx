import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClaimRunner",
  description: "One intake call. Agent swarm. Demand packet."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="mission-shell antialiased">{children}</body>
    </html>
  );
}
