"use client";

import React, { useContext } from "react";
import { usePathname } from "next/navigation";
import Navbar from "./Navbar/Navbar";
import Footer from "./Footer/Footer";
import CartDrawer from "./cart/cart";
import Chatbot from "./Chatbot/Chatbot";
import WhatsApp from "./WhatsApp/WhatsApp";
import AnalyticsTracker from "./AnalyticsTracker";
import { CartContext } from "../context/CartContext";

export default function MainLayoutClient({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { openCart } = useContext(CartContext);
  const noNavFooter =
    pathname === "/login" ||
    pathname === "/verify-email" ||
    pathname === "/checkout" ||
    pathname === "/register" ||
    pathname.startsWith("/visualizer") ||
    pathname.startsWith("/rug-studio");

  return (
    <div className="flex flex-col min-h-screen">
      <AnalyticsTracker />
      {!noNavFooter && <Navbar onCartClick={openCart} />}

      <main className="flex-grow">{children}</main>

      {!noNavFooter && <Footer />}
      <CartDrawer />
      {!noNavFooter && (
        <>
          <Chatbot />
          <WhatsApp />
        </>
      )}
    </div>
  );
}
