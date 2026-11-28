import type { Metadata } from "next";
import BlogNew from "../../components/blog/BlogNew";

export const metadata: Metadata = {
  title: "The Safina Journal",
  description:
    "Stories on artisanal hand-knotting, natural botanical dyes, sustainable silk, and luxury interior design.",
  alternates: { canonical: "/blogs" },
};

export default function Page() {
  return <BlogNew />;
}
