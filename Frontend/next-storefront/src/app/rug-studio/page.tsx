import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { Suspense } from "react";

const RugStudioClient = dynamic(() => import("./RugStudioClient"));

export const metadata: Metadata = {
  title: "Rug Studio",
  description:
    "Customise your rug colours with Safina Rug Studio — advanced colour extraction, wool yarn palette matching, and bespoke quote requests.",
  alternates: { canonical: "/rug-studio" },
  openGraph: {
    title: "Rug Studio | Safina Carpets",
    description:
      "Customise your rug colours and dimensions with Safina wool shades.",
    url: "/rug-studio",
  },
};

export default function RugStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#1a1a1a] flex items-center justify-center text-white text-sm">
          Loading Safina Rug Studio…
        </div>
      }
    >
      <RugStudioClient />
    </Suspense>
  );
}
