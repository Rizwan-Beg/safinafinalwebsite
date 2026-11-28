"use client";

import React from "react";
import { useCms } from "../context/CmsContext";

export default function CmsPolicyView({
  policyKey,
  fallback,
}: {
  policyKey: string;
  fallback: React.ReactNode;
}) {
  const { page } = useCms();
  const cmsPolicy = page?.[policyKey];

  if (!cmsPolicy?.body?.trim()) {
    return <>{fallback}</>;
  }

  return (
    <div className="min-h-screen bg-[#fcfbf9] py-12 sm:py-16">
      <div className="max-w-4xl mx-auto px-5 sm:px-6 lg:px-8">
        <h1 className="font-display text-4xl sm:text-5xl text-[#171717] mb-8 text-center border-b border-black/10 pb-6">
          {cmsPolicy.title || policyKey}
        </h1>
        {cmsPolicy.lastUpdated && (
          <p className="text-gray-600 mb-6">
            <strong>Last Updated:</strong> {cmsPolicy.lastUpdated}
          </p>
        )}
        <div className="prose prose-lg max-w-none whitespace-pre-wrap text-gray-700 leading-relaxed">
          {cmsPolicy.body}
        </div>
      </div>
    </div>
  );
}

