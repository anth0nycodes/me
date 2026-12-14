import { CaseStudyCards } from "@/components/case-study/case-study-cards";
import { CompanyFavicon } from "@/components/home/favicon";
import { TextLink } from "@/components/ui/text-link";
import { CASE_STUDIES } from "@/data/case-studies";
import { DATA } from "@/data/me";

export default function WorkPage() {
  return (
    <>
      {/* the top padding matches the sidebar's, so the page label lines up with the name beside it */}
      <div className="flex flex-col gap-16 pt-10 lg:gap-20 lg:pt-40">
        <header className="flex flex-col gap-4">
          <p className="text-muted-foreground enter text-xs [--enter-index:1]">
            Work
          </p>
          <h1 className="enter max-w-[34rem] text-[1.625rem] leading-[1.2] font-medium tracking-[-0.025em] text-balance [--enter-index:2] sm:text-[1.875rem] lg:max-w-[44rem]">
            {DATA.name.split(" ")[0]} is a product designer in NYC, designing
            interfaces that feel as good as they look.
          </h1>
          {/* side by side, wrapping to a stack when a narrow screen can't fit both on a line. Each
              line stays whole */}
          <dl className="enter mt-1 flex flex-wrap gap-x-20 gap-y-4 text-sm [--enter-index:3]">
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground text-xs">Currently</dt>
              <dd className="whitespace-nowrap">
                Designing @{" "}
                <CompanyFavicon
                  href="https://magichour.ai"
                  className="mr-1 inline-block align-[-2px]"
                />
                <TextLink href="https://magichour.ai">Magic Hour</TextLink>
              </dd>
              {/* the job's remote */}
              <dd className="text-muted-foreground whitespace-nowrap">
                From my bedroom
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground text-xs">Previously</dt>
              <dd className="whitespace-nowrap">
                Engineered @{" "}
                <CompanyFavicon
                  href="https://deep24.com"
                  className="mr-1 inline-block align-[-2px]"
                />
                <TextLink href="https://deep24.com">Deep24</TextLink>,{" "}
                <CompanyFavicon
                  href="https://magichour.ai"
                  className="mr-1 inline-block align-[-2px]"
                />
                <TextLink href="https://magichour.ai">Magic Hour</TextLink> &
                more
              </dd>
              {/* a second line, like the one under Currently */}
              <dd className="text-muted-foreground whitespace-nowrap">
                Before I switched to design
              </dd>
            </div>
          </dl>
        </header>
        {/* from lg up the cards overhang both of the content's edges by 12px, while the text above
            stays inside them */}
        <section
          aria-label="Case studies"
          className="enter [--enter-index:4] lg:-mx-3"
        >
          <CaseStudyCards posts={CASE_STUDIES} />
        </section>
      </div>
    </>
  );
}
