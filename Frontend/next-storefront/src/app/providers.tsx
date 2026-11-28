"use client";

import React from "react";
import { AuthProvider } from "../context/AuthContext";
import { CartProvider } from "../context/CartContext";
import { WishlistProvider } from "../context/WishlistContext";
import { CurrencyProvider } from "../context/CurrencyContext";
import { CmsProvider } from "../context/CmsContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <CurrencyProvider>
        <CmsProvider>
          <CartProvider>
            <WishlistProvider>
              {children}
            </WishlistProvider>
          </CartProvider>
        </CmsProvider>
      </CurrencyProvider>
    </AuthProvider>
  );
}
