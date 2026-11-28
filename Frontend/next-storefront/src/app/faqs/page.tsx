import type { Metadata } from "next";
import FaqNew from "../../components/Faq/FaqNew";

export const metadata: Metadata = {
  title: "Frequently Asked Questions",
  description:
    "Answers about handmade rug materials, bespoke sizing in Rug Studio, care instructions, shipping, and 14-day returns.",
  alternates: { canonical: "/faqs" },
};

export default function Page() {
  return <FaqNew />;
}
