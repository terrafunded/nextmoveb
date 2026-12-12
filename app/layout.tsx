import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://nextmoveb.com"),
  title: { default: "Next Move B", template: "%s · Next Move B" },
  description: "Distinct ways to make money, each researched until you can decide.",
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
  openGraph: {
    title: "Next Move B",
    siteName: "Next Move B",
    type: "website",
    url: "https://nextmoveb.com",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Next Move B" }],
  },
  twitter: { card: "summary_large_image", title: "Next Move B", images: ["/og-image.png"] },
};

export const viewport: Viewport = {
  themeColor: "#0c1a2d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
