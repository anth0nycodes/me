import { notFound } from "next/navigation";
import { CASE_STUDY_COVERS } from "@/components/case-study/covers";

/**
 * Dev only: one case study's cover art alone, filling the viewport, for
 * scripts/capture-case-study-covers.mjs to save as the image the Work cards show. Not served in
 * production.
 */
export default async function CoverPage({ params }: { params: Promise<{ slug: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { slug } = await params;
  const Cover = CASE_STUDY_COVERS[slug];
  if (!Cover) notFound();

  return <Cover className="fixed inset-0 z-[9999] size-full" />;
}
