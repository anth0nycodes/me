import Image from "next/image";
import { DATA } from "@/data/me";
import { cn } from "@/lib/utils";

interface FaviconProps {
  src: string;
  // a version for the dark theme, for icons that would vanish on a dark page
  srcDark?: string;
  // empty when the company's name sits right beside it, as it usually does
  alt?: string;
  // the icon's width and height, in px
  size?: number;
  className?: string;
}

/** A company's site icon, swapped for its dark version in the dark theme when it has one. */
export function Favicon({
  src,
  srcDark,
  alt = "",
  size = 14,
  className,
}: FaviconProps) {
  const base = cn("shrink-0 rounded-[3px]", className);
  const image = (source: string, extra?: string) => (
    <Image
      src={source}
      width={size}
      height={size}
      alt={alt}
      className={cn(base, extra)}
      style={{ width: size, height: size }}
    />
  );

  if (!srcDark) return image(src);
  return (
    <>
      {image(src, "dark:hidden")}
      {image(srcDark, "hidden dark:inline-block")}
    </>
  );
}

/** The icon for the company at `href`, from the work history in data/me. */
export function CompanyFavicon({
  href,
  size,
  className,
}: {
  href: string;
  size?: number;
  className?: string;
}) {
  const job = DATA.work.find((entry) => entry.href === href);
  if (!job) return null;
  return (
    <Favicon
      src={job.favicon}
      srcDark={"faviconDark" in job ? job.faviconDark : undefined}
      size={size}
      className={className}
    />
  );
}
