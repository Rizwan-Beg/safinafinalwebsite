import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-[75vh] bg-shibumi-white flex flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-body text-[10px] uppercase tracking-[0.45em] text-[#7A0C13] mb-4">
        404 — Page Not Found
      </p>
      <h1 className="font-display text-4xl md:text-6xl text-shibumi-black mb-5 tracking-wide">
        This Thread Could Not Be Found
      </h1>
      <p className="font-body text-sm text-shibumi-dark-gray/70 max-w-md mb-10 leading-relaxed">
        The piece or page you are looking for may have been moved or is no longer in our archive.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Link
          href="/catalog"
          className="bg-shibumi-black text-white font-body text-[10px] uppercase tracking-[0.25em] py-4 px-9 hover:bg-[#7A0C13] transition-colors"
        >
          Explore Collection
        </Link>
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
