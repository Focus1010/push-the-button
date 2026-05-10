import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Push The Button",
  description: "Real-time USDC elimination game on Farcaster",
  other: {
    "fc:miniapp": JSON.stringify({
      version: "1",
      imageUrl: "/og.svg",
      button: {
        title: "Push The Button",
        action: {
          type: "launch_frame",
          name: "Push The Button",
          url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
        }
      }
    })
  }
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
