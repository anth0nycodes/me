import type { Metadata } from "next";
import { Fraunces, Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { ReactNode } from "react";
import { PixelCursor } from "@/components/pixel-cursor";
import { RouteTransitions } from "@/components/route-transitions";
import { SmoothScroll } from "@/components/smooth-scroll";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AudioProvider } from "@/context/AudioProvider";
import { DATA } from "@/data/me";
import { cn } from "@/lib/utils";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// headings: page titles, case study titles and subheadings
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(DATA.url),
  // the home page's title. Every other page sets its own, shown as it is
  title: DATA.name,
  description: DATA.description,

  keywords: [
    "Anthony Hoang",
    "Anthony Hoang portfolio",
    "anth0nycodes",
    "Product Designer",
    "Product Designer portfolio",
    "Product design case studies",
    "UI/UX Designer",
    "Designer who codes",
  ],
  openGraph: {
    title: `${DATA.name}`,
    description: DATA.description,
    url: DATA.url,
    siteName: `${DATA.name}`,
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "https://anthonyhoang.dev/opengraph.png",
        width: 1200,
        height: 630,
        alt: DATA.name,
      },
    ],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  twitter: {
    title: `${DATA.name}`,
    card: "summary_large_image",
    images: ["https://anthonyhoang.dev/opengraph.png"],
    description: DATA.description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "font-sans",
        geistSans.variable,
        geistMono.variable,
        fraunces.variable
      )}
    >
      <body className="bg-background flex min-h-screen w-full flex-col font-sans antialiased selection:bg-(--selection)">
        <AudioProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="dark"
            disableTransitionOnChange
          >
            <TooltipProvider>
              {/* each section's own layout lays the page out: (site) for the pages with the
                  sidebar, (case-study) for reading a case study */}
              {children}
            </TooltipProvider>
            <SmoothScroll />
            <RouteTransitions />
            <PixelCursor />
            <Analytics />
          </ThemeProvider>
        </AudioProvider>
      </body>
    </html>
  );
}
