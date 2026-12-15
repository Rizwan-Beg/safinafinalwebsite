import React from "react";

export default function Loading() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-4">
      <div className="w-8 h-8 border-2 border-[#7A0C13]/20 border-t-[#7A0C13] rounded-full animate-spin mb-4" />
      <p className="text-[11px] uppercase tracking-[0.25em] text-black/45">
        Safina Carpets
      </p>
    </div>
  );
}
