import { ReactNode } from "react";
import { ScrollToTop } from "@/components/scroll-to-top";

/**
 * Reading a case study: no sidebar or frame, just the page full width. Each case study brings its
 * own top-level navigation, which needs its name.
 */
export default function CaseStudyLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <main className="w-full flex-1 px-4 pb-24">{children}</main>
      <ScrollToTop />
    </>
  );
}
