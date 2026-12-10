"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

interface CmsEntry {
  title?: string;
  body?: string;
  lastUpdated?: string;
  topics?: string[];
  [key: string]: unknown;
}

interface CmsState {
  homepage: Record<string, CmsEntry>;
  navigation: Record<string, CmsEntry>;
  page: Record<string, CmsEntry>;
  loaded: boolean;
}

const CmsContext = createContext<CmsState>({
  homepage: {},
  navigation: {},
  page: {},
  loaded: false,
});

export function CmsProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<CmsState>({
    homepage: {},
    navigation: {},
    page: {},
    loaded: false,
  });

  useEffect(() => {
    const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
    const pubKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

    fetch(`${medusaUrl}/store/cms`, {
      headers: {
        "x-publishable-api-key": pubKey,
      },
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((data) => {
        if (data && (data.homepage || data.navigation || data.page)) {
          setState({
            homepage: data.homepage || {},
            navigation: data.navigation || {},
            page: data.page || {},
            loaded: true,
          });
        } else {
          setState((prev) => ({ ...prev, loaded: true }));
        }
      })
      .catch(() => {
        setState((prev) => ({ ...prev, loaded: true }));
      });
  }, []);

  return <CmsContext.Provider value={state}>{children}</CmsContext.Provider>;
}

export function useCms() {
  return useContext(CmsContext);
}

