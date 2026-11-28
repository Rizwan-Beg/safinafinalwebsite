"use client";
import React, { createContext, useMemo } from "react";

export const CurrencyContext = createContext(null);

export const REGIONS = [
  { code: "IN", name: "India", flag: "🇮🇳", currency: "INR", symbol: "₹", rate: 1.0, locale: "en-IN" },
];

export const CurrencyProvider = ({ children }) => {
  const selectedRegion = REGIONS[0];

  const formatAmount = (inrAmount) => {
    if (!inrAmount || isNaN(inrAmount)) return "₹0";
    const rounded = Math.round(Number(inrAmount));
    return `₹${rounded.toLocaleString("en-IN")}`;
  };

  const value = useMemo(
    () => ({
      currency: "INR",
      setCurrency: () => {},
      regions: REGIONS,
      selectedRegion,
      selectRegion: () => {},
      isSelectorOpen: false,
      openSelector: () => {},
      closeSelector: () => {},
      showBanner: false,
      dismissBanner: () => {},
      formatAmount,
      getPrice: (product) => {
        if (!product) {
          return { price: 0, rawPrice: 0, symbol: "₹", formatted: "₹0" };
        }
        let inrAmount = 0;
        if (typeof product === "number") {
          inrAmount = product;
        } else if (product.priceData) {
          inrAmount = Number(product.priceData.inr || product.priceData.raw || 0);
        } else {
          inrAmount = Number(product.price || product.amount || 0);
        }
        const rounded = Math.round(inrAmount);
        return {
          price: rounded,
          rawPrice: inrAmount,
          symbol: "₹",
          formatted: `₹${rounded.toLocaleString("en-IN")}`,
        };
      },
    }),
    []
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};
