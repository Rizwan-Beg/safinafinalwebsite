"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Storefront route error:", error);
  }, [error]);

  return (
    <main className="min-h-[75vh] bg-shibumi-white flex flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-body text-[10px] uppercase tracking-[0.45em] text-[#7A0C13] mb-4">
        Unexpected Error
      </p>
      <h1 className="font-display text-3xl md:text-5xl text-shibumi-black mb-5 tracking-wide">
        Something Interrupted This Experience
      </h1>
      <p className="font-body text-sm text-shibumi-dark-gray/70 max-w-md mb-10 leading-relaxed">
        Please try refreshing this view. If the issue persists, return to our main gallery.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => reset()}
          className="bg-shibumi-black text-white font-body text-[10px] uppercase tracking-[0.25em] py-4 px-9 hover:bg-[#7A0C13] transition-colors cursor-pointer"
        >
          Try Again
        </button>
        <Link
          href="/"
          className="border border-shibumi-black/20 text-shibumi-black font-body text-[10px] uppercase tracking-[0.25em] py-4 px-9 hover:border-shibumi-black transition-colors"
        >
          Return Home
        </Link>
      </div>
    </main>
  );
}
