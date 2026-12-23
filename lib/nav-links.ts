/** The site's pages, as the sidebar and the pill menu list them. */
export const NAV_LINKS = [
  // case study pages live under Work, so it stays marked while reading one
  {
    href: "/",
    label: "Work",
    isCurrent: (path: string) =>
      path === "/" || path.startsWith("/case-studies"),
  },
  {
    href: "/sandbox",
    label: "Sandbox",
    // each artifact has its own path under it
    isCurrent: (path: string) => path.startsWith("/sandbox"),
  },
  {
    href: "/about",
    label: "About",
    isCurrent: (path: string) => path.startsWith("/about"),
  },
];
