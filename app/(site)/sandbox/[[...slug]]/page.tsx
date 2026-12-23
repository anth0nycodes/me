import { Metadata } from "next";
import { Sandbox } from "@/components/sandbox/sandbox";
import { ARTIFACTS } from "@/data/sandbox";

interface SandboxPageProps {
  params: Promise<{ slug?: string[] }>;
}

// /sandbox itself, then a page per artifact so each can be linked to
export function generateStaticParams() {
  return [{ slug: [] }, ...ARTIFACTS.map(({ slug }) => ({ slug: [slug] }))];
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: SandboxPageProps): Promise<Metadata> {
  const { slug } = await params;
  const artifact = ARTIFACTS.find((item) => item.slug === slug?.[0]);
  return {
    // the same for every artifact, since moving between them doesn't load a new page
    title: "Sandbox",
    description: artifact
      ? `${artifact.title}: ${artifact.description}`
      : "Small experiments in motion, type and interaction.",
  };
}

export default function SandboxPage() {
  return <Sandbox />;
}
