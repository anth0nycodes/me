"use client";

import type { ComponentType, SVGProps } from "react";
import { Github, Linkedin, Mail } from "lucide-react";
import useSound from "use-sound";
import { XIcon } from "@/components/home/svgs";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import { DATA } from "@/data/me";
import { useHaptics } from "@/hooks/use-haptics";
import { HOVER_FILL } from "@/lib/hover-fill";
import { cn } from "@/lib/utils";

export interface SocialLink {
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

// also listed in the pill menu (components/pill-nav.tsx)
export const SOCIAL_LINKS: SocialLink[] = [
  { label: DATA.email, href: `mailto:${DATA.email}`, icon: Mail },
  { label: "@anth0nycodes", href: "https://x.com/anth0nycodes", icon: XIcon },
  {
    label: "anth0nycodes",
    href: "https://github.com/anth0nycodes",
    icon: Github,
  },
  {
    label: "anth0nycodes",
    href: "https://www.linkedin.com/in/anth0nycodes",
    icon: Linkedin,
  },
];

/** The contact and social links, each an icon with its label: the foot of the sidebar. */
export function LinksSection({ className }: { className?: string }) {
  const { audioEnabled } = useAudioEnabled();
  const [playHoverSFX] = useSound("/audio/hover-tick.wav", {
    volume: 0.125,
    soundEnabled: audioEnabled,
  });
  const { trigger } = useHaptics();

  return (
    <section
      aria-label="Contact and links"
      className={cn("flex flex-col gap-3 text-sm", className)}
    >
      <p className="text-muted-foreground text-xs">form follows function.</p>
      <ul className="flex flex-col gap-0.5">
        {SOCIAL_LINKS.map(({ label, href, icon: Icon }) => (
          <li key={href} className="flex">
            <a
              href={href}
              target={href.startsWith("mailto:") ? undefined : "_blank"}
              rel="noopener noreferrer"
              onMouseEnter={() => playHoverSFX()}
              onClick={() => trigger("light")}
              className={cn(HOVER_FILL, "flex min-w-0 items-center gap-2 py-1")}
            >
              <Icon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
