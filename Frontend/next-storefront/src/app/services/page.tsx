import type { Metadata } from "next";
import ServicesNew from "../../components/Services/ServicesNew";

export const metadata: Metadata = {
  title: "Bespoke Rug Services",
  description:
    "Custom sizing, wool yarn colour matching, interior design trade consultations, and heirloom rug restoration services.",
  alternates: { canonical: "/services" },
};

export default function Page() {
  return <ServicesNew />;
}
