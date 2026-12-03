import { Metadata } from "next";
import { CaseStudyCards } from "@/components/case-study/case-study-cards";
import { PageTransition } from "@/components/page-transition";
import { CASE_STUDIES } from "@/data/case-studies";

export const metadata: Metadata = {
  title: "Case Studies",
  description:
    "Product design case studies: the problem, the research, and the decisions behind each.",
};

export default async function CaseStudiesPage() {
  return (
    <PageTransition>
      <section
        data-case-studies
        className="flex max-w-5xl flex-col gap-10 pt-10 lg:pt-40"
      >
        <h1 className="enter text-[1.875rem] leading-tight font-medium tracking-[-0.025em] [--enter-index:1] sm:text-[2.5rem]">
          Case studies
        </h1>
        <div className="enter [--enter-index:2]">
          <CaseStudyCards posts={CASE_STUDIES} />
        </div>
      </section>
    </PageTransition>
  );
}
