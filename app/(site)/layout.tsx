import { ReactNode } from "react";
import { PageFrame } from "@/components/page-frame";
import { PillNav } from "@/components/pill-nav";
import { Sidebar } from "@/components/sidebar";

/** Work, About and the case study index: the framed sheet with the sidebar beside the page. */
export default function SiteLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    // between its own pages the frame and sidebar hold still while the page zooms (components/
    // route-transitions.tsx); out to a case study, it all zooms away as one
    <>
      <PageFrame />
      <PillNav />
      {/* from lg up: a centered sheet, the sidebar pinned in its first column and the page in the
          second, both lined up with the frame's columns (the rails in globals.css). Below lg the
          sidebar gives way to the floating pill, with room left for it above the page; its menu
          holds the contact links too */}
      <div className="mx-auto flex w-full max-w-(--sheet-max) flex-1 flex-col lg:grid lg:grid-cols-[var(--rail-w)_minmax(0,1fr)] lg:items-start">
        <Sidebar />
        <main className="w-full min-w-0 flex-1 px-4 pt-12 pb-24 lg:min-h-dvh lg:pt-0 lg:pr-(--rail-r) lg:pb-32 lg:pl-0">
          {children}
        </main>
      </div>
    </>
  );
}
