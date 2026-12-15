"use client";

import React from "react";
import Link from "next/link";

const VerifyEmail = () => {
  return (
    <div className="min-h-[70vh] bg-[#faf8f6] flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white border border-black/10 p-8 text-center">
        <h2 className="font-display text-2xl font-light text-black mb-2">
          Direct Sign-In Enabled
        </h2>
        <p className="text-sm text-black/60 mb-6">
          Safina Carpets accounts are activated immediately upon registration—no separate email verification link is required.
        </p>
        <Link
          href="/login"
          className="inline-block bg-[#7A0C13] text-white text-xs uppercase tracking-[0.2em] py-3 px-6 hover:bg-[#5f090f] transition"
        >
          Go to Sign In
        </Link>
      </div>
    </div>
  );
};

export default VerifyEmail;
