import type { Metadata } from "next";
import AboutUsNew from "../../components/AboutUs/AboutUsNew";

export const metadata: Metadata = {
  title: "Our Heritage & Story",
  description:
    "Discover four generations of Mughal hand-knotted rug craftsmanship at Safina Carpets since 1970.",
  alternates: { canonical: "/about" },
};

export default function Page() {
  return <AboutUsNew />;
}
