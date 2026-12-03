import { ReactNode } from "react";
import { BackButton } from "@/components/case-study/back-button";
import { PageTransition } from "@/components/page-transition";
import { ScrollToTop } from "@/components/scroll-to-top";

/**
 * Reading a case study: no sidebar or frame, just the page full width with a back button pinned to
 * the top left.
 */
export default function CaseStudyLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    // leaves as one, back button and all, when heading back to Work
    <PageTransition>
      <BackButton />
      <main className="w-full flex-1 px-6 pb-24">{children}</main>
      <ScrollToTop />
    </PageTransition>
  );
}
