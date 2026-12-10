"use client";

import Link from "next/link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f9f6f2] text-[#1a1a1a] flex flex-col items-center justify-center px-6 text-center font-sans">
        <p className="text-[10px] uppercase tracking-[0.45em] text-[#7A0C13] mb-4">
          Safina Carpets
        </p>
        <h1 className="text-3xl md:text-5xl font-serif mb-5">
          We Encountered an Unexpected Issue
        </h1>
        <p className="text-sm text-black/65 max-w-md mb-10">
          Please reload the page or return to the homepage to continue browsing.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => reset()}
            className="bg-black text-white text-[10px] uppercase tracking-[0.25em] py-4 px-9 cursor-pointer"
          >
            Reload Page
          </button>
          <Link
            href="/"
            className="border border-black/20 text-black text-[10px] uppercase tracking-[0.25em] py-4 px-9"
          >
            Home
          </Link>
        </div>
      </body>
    </html>
  );
}
