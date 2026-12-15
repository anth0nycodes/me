import { Metadata } from "next";
import { Age } from "@/components/about/age";
import { ExperienceList } from "@/components/about/experience-list";
import { FoodCarousel } from "@/components/about/food-carousel";
import { Stamp } from "@/components/about/stamp";
import { MeEmoticon } from "@/components/me-emoticon";
import { TextLink } from "@/components/ui/text-link";
import { DATA } from "@/data/me";

export const metadata: Metadata = {
  title: "About",
  description: `${DATA.name}, a product designer in ${DATA.location}.`,
};

export default function AboutPage() {
  return (
    <>
      {/* the top padding matches the sidebar's, so the page label lines up with the name beside it */}
      <div className="flex flex-col gap-20 pt-10 lg:pt-40">
        <section
          aria-labelledby="about-heading"
          className="flex flex-col gap-6"
        >
          <h1
            id="about-heading"
            className="text-muted-foreground enter w-max text-xs [--enter-index:1]"
          >
            About
          </h1>
          {/* the tagline: the short version, big */}
          <div className="enter flex max-w-[34rem] flex-col gap-4 text-[1.625rem] leading-[1.2] font-medium tracking-[-0.025em] text-balance [--enter-index:2] sm:text-[1.875rem]">
            <p>
              Hey, I&apos;m{" "}
              {/* the little paper me rides along with my name, so they never wrap apart */}
              <span className="whitespace-nowrap">
                {DATA.name.split(" ")[0]}
                <MeEmoticon className="ml-1.5 inline-block size-[1.25em] -translate-y-[0.06em] align-middle" />
                ,
              </span>{" "}
              a{" "}
              <span className="whitespace-nowrap">
                <Age />
                -year-old
              </span>{" "}
              product designer in NYC.
            </p>
            <p>
              I&apos;ve always found it so cool how you can create anything you
              imagine with enough time, effort, and a bit of caffeine.
            </p>
          </div>
          {/* two stamps dropped in a row under it, wider than the text: the setup tilted one way, me
            the other, tucked under its corner */}
          <div className="enter flex max-w-[44rem] items-end py-6 [--enter-index:3] sm:py-8">
            <Stamp
              src="/about/setup"
              alt="My desk: a monitor with a light bar showing Figma, a cream keyboard, and a row of anime figures"
              width={960}
              height={720}
              caption="My setup"
              tilt={-3}
              className="w-[62%] shrink-0"
            />
            <Stamp
              src="/about/me"
              alt="Me in a store trying on a VR headset, in a brown tee and denim shorts"
              width={720}
              height={960}
              caption="Me, testing gadgets"
              tilt={5}
              className="-mb-4 -ml-[6%] w-[38%] shrink-0"
            />
          </div>
          {/* the long version, as body text */}
          <div className="text-muted-foreground enter flex max-w-[36rem] flex-col gap-5 text-[0.9375rem] leading-[1.7] [--enter-index:4]">
            <p>
              I started out in frontend development, interning as an engineer at{" "}
              <TextLink href="https://magichour.ai" underline="hover">
                Magic Hour
              </TextLink>{" "}
              and{" "}
              <TextLink href="https://deep24.com" underline="hover">
                Deep24
              </TextLink>
              , before moving into product design. Now I&apos;m back at Magic
              Hour as a product design intern. On the side, I made{" "}
              <TextLink href="https://tracemark.fun">Tracemark</TextLink>, a
              browser extension for marking up any website.
            </p>
            <p>
              Growing up, I was always the one noticing the tiny details most
              people missed, like something sitting slightly crooked on the
              counter, a single loose thread on someone&apos;s shirt, or a
              friend not quite sounding like their usual self — which is
              probably why I ended up in product design, where the little
              details matter most haha
            </p>
            <p>
              I also love exploring the city, solving Rubik&apos;s cubes, and
              playing Roblox (my favorite game ever since I was 9 😭)
            </p>
            <p>
              When I&apos;m not designing, I&apos;m usually doomscrolling, lying
              in bed, or doing both simultaneously 😂
            </p>
          </div>
        </section>
        <section
          aria-labelledby="experience-heading"
          className="flex max-w-[36rem] flex-col gap-4"
        >
          <h2 id="experience-heading" className="text-sm">
            — Experience
          </h2>
          <ExperienceList />
        </section>
        <section aria-labelledby="foodie-heading">
          <FoodCarousel
            labelledBy="foodie-heading"
            heading={
              <h2 id="foodie-heading" className="text-sm">
                — I&apos;m also a huge foodie
              </h2>
            }
          />
        </section>
      </div>
    </>
  );
}
