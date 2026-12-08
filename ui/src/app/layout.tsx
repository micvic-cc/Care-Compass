import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import "./globals.css";
import { ReviewOverlay } from "@/components/dev-review/review-overlay";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["300", "400"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Care Compass",
  description: "Mobile clinic placing for Agents for Impact 2026, table 5",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={dmSans.variable}>
      <body>
        {children}
        {process.env.NODE_ENV === "development" && <ReviewOverlay />}
      </body>
    </html>
  );
}
