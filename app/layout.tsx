import type { Metadata, Viewport } from "next";
import { Refresh } from "@/components/Refresh";
import { TimeZone } from "@/components/TimeZone";
import { viewerZone, ZONE_COOKIE } from "@/lib/viewer";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "monery", template: "%s · monery" },
  description: "Balances and spending in Hong Kong dollars and rupiah.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "monery", statusBarStyle: "default" },
  formatDetection: { telephone: false, date: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Refresh />
        <TimeZone cookie={ZONE_COOKIE} known={await viewerZone()} />
      </body>
    </html>
  );
}
