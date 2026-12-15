"use client";
import React, { createContext, useState, useEffect, useContext } from "react";
import { AuthContext } from "./AuthContext";
import toast from "react-hot-toast";

export const CartContext = createContext(null);

export const CartProvider = ({ children }) => {
  const { user, isLoading: authLoading } = useContext(AuthContext);
  const [cart, setCart] = useState(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const toastOptions = {
    style: {
      borderRadius: "0px",
      background: "#000000",
      color: "#ffffff",
      padding: "16px 24px",
      fontFamily: '"Libre Franklin", sans-serif',
      fontSize: "10px",
      textTransform: "uppercase",
      letterSpacing: "0.1em",
      border: "1px solid rgba(255,255,255,0.1)",
    },
    iconTheme: {
      primary: "#7A0C13",
      secondary: "#fff",
    },
  };

  const getHeaders = (withJson = true) => {
    const token = typeof window !== "undefined" ? localStorage.getItem("medusa_auth_token") : null;
    const headers = {
      ...(withJson ? { "Content-Type": "application/json" } : {}),
      "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  };

  const ensureCart = async () => {
    if (typeof window !== "undefined" && window.__safinaEnsureCartPromise) {
      return window.__safinaEnsureCartPromise;
    }
    const run = async () => {
    let cartId = typeof window !== "undefined" ? localStorage.getItem("cart_id") : null;
    const baseUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
    const publishableKey = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "";

    if (cartId) {
      try {
        const response = await fetch(`${baseUrl}/store/carts/${cartId}`, {
          headers: getHeaders(false),
          signal: AbortSignal.timeout(25000),
        });
        if (response.ok) {
          const { cart: existingCart } = await response.json();
          setCart(existingCart);
          return existingCart;
        }
        throw new Error(`Invalid cart (${response.status})`);
      } catch (err) {
        console.warn("Cart fetch failed:", err);
        const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
        if (isTimeout) return null;
        if (typeof window !== "undefined") localStorage.removeItem("cart_id");
      }
    }

    let regionId =
      typeof window !== "undefined" ? sessionStorage.getItem("medusa_default_region_id") : null;
    if (!regionId) {
      try {
        const regRes = await fetch(`${baseUrl}/store/regions`, {
          headers: { "x-publishable-api-key": publishableKey },
          signal: AbortSignal.timeout(25000),
        });
        if (regRes.ok) {
          const { regions } = await regRes.json();
          if (regions && regions.length > 0) {
            regionId = regions[0].id;
            if (typeof window !== "undefined") {
              sessionStorage.setItem("medusa_default_region_id", regionId);
            }
          }
        }
      } catch (e) {
        console.warn("Could not fetch regions dynamically:", e);
      }
    }

    try {
      const response = await fetch(`${baseUrl}/store/carts`, {
        method: "POST",
        headers: getHeaders(true),
        body: JSON.stringify(regionId ? { region_id: regionId } : {}),
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.message || `Failed to create cart (HTTP ${response.status})`);
      }

      const { cart: newCart } = await response.json();
      if (typeof window !== "undefined") localStorage.setItem("cart_id", newCart.id);
      setCart(newCart);
      return newCart;
    } catch (e) {
      console.warn("Medusa cart initialization failed:", e?.message || e);
      return null;
    }
    };

    const p = run().finally(() => {
      if (typeof window !== "undefined") {
        window.__safinaEnsureCartPromise = null;
      }
    });
    if (typeof window !== "undefined") {
      window.__safinaEnsureCartPromise = p;
    }
    return p;
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user?.id) {
      setCart(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;

    const initCart = async () => {
      setIsLoading(true);
      const activeCart = await ensureCart();
      if (cancelled) return;

      if (user?.id && activeCart && (!activeCart.customer_id || activeCart.email !== user.email)) {
        try {
          const baseUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
          const response = await fetch(`${baseUrl}/store/carts/${activeCart.id}`, {
            method: "POST",
            headers: getHeaders(true),
            body: JSON.stringify({
              customer_id: user.id,
              email: user.email,
            }),
            signal: AbortSignal.timeout(25000),
          });

          if (response.ok && !cancelled) {
            const { cart: updatedCart } = await response.json();
            setCart(updatedCart);
          }
        } catch (e) {
          console.warn("Cart association failed", e);
        }
      }
      if (!cancelled) setIsLoading(false);
    };

    initCart();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user?.id, user?.email]);

  const addToCart = async (productToAdd) => {
    if (productToAdd?.isSoldOut) {
      toast.error("This rug is sold out.", toastOptions);
      return false;
    }

    if (!user?.id) {
      toast.error("Please sign in to add items to your bag.", toastOptions);
      if (typeof window !== "undefined") {
        const redirect = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = `/login?redirect=${redirect}`;
      }
      return false;
    }

    const toastId = toast.loading("Adding to cart...", toastOptions);
    try {
      const activeCart = cart?.id ? cart : await ensureCart();
      if (!activeCart?.id) {
        throw new Error("Unable to connect to store cart. Please ensure the store server is running.");
      }

      const variantId =
        productToAdd?.variant_id ||
        (Array.isArray(productToAdd?.variants) && productToAdd.variants[0]?.id);

      if (!variantId) {
        throw new Error("Please select an available size/variant for this rug.");
      }

      const quantityToAdd = Math.max(1, Number(productToAdd.quantity) || 1);
      const baseUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
      const response = await fetch(`${baseUrl}/store/carts/${activeCart.id}/line-items`, {
        method: "POST",
        headers: getHeaders(true),
        body: JSON.stringify({
          variant_id: variantId,
          quantity: quantityToAdd,
        }),
        signal: AbortSignal.timeout(25000),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || "Failed to add to collection.");
      }

      setCart(result.cart);
      import("../components/AnalyticsTracker")
        .then(({ trackStorefrontEvent }) => {
          trackStorefrontEvent("add_to_cart", {
            product_id: productToAdd.id,
            product_title: productToAdd.name || productToAdd.title,
          });
        })
        .catch(() => {});
      toast.success(`${productToAdd.name || productToAdd.title || "Item"} added to bag.`, {
        id: toastId,
        duration: 3500,
        ...toastOptions,
      });
      setIsCartOpen(true);
      return true;
    } catch (err) {
      let errorMessage = err?.message || "Failed to add to bag.";
      if (errorMessage.includes("Stock location")) {
        errorMessage = "Item unavailable at current location.";
      }
      toast.error(errorMessage, { id: toastId, duration: 4000, ...toastOptions });
      return false;
    }
  };

  const updateQuantity = async (lineItemId, newQuantity) => {
    if (!cart?.id) return;
    if (newQuantity < 1) {
      return removeItem(lineItemId);
    }
    try {
      const baseUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
      const response = await fetch(`${baseUrl}/store/carts/${cart.id}/line-items/${lineItemId}`, {
        method: "POST",
        headers: getHeaders(true),
        body: JSON.stringify({ quantity: newQuantity }),
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) throw new Error("Failed to update quantity.");

      const { cart: updatedCart } = await response.json();
      setCart(updatedCart);
    } catch (err) {
      console.error("Error updating cart:", err);
      toast.error("Failed to update quantity.", toastOptions);
    }
  };

  const removeItem = async (lineItemId, productName) => {
    if (!cart?.id) return;
    try {
      const baseUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
      const response = await fetch(`${baseUrl}/store/carts/${cart.id}/line-items/${lineItemId}`, {
        method: "DELETE",
        headers: getHeaders(false),
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) throw new Error("Failed to remove item.");

      const { cart: updatedCart } = await response.json();
      setCart(updatedCart);
      toast.success(`${productName || "Item"} removed from bag.`, toastOptions);
    } catch (err) {
      console.error("Error removing item:", err);
      toast.error("Failed to remove item.", toastOptions);
    }
  };

  const updateCart = async (payload) => {
    if (!cart?.id) return null;
    const baseUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
    const response = await fetch(`${baseUrl}/store/carts/${cart.id}`, {
      method: "POST",
      headers: getHeaders(true),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      throw new Error("Failed to update cart");
    }
    const { cart: updatedCart } = await response.json();
    setCart(updatedCart);
    return updatedCart;
  };

  const clearCart = () => {
    setCart(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem("cart_id");
      Object.keys(sessionStorage).forEach((k) => {
        if (k.startsWith("safina_products_")) sessionStorage.removeItem(k);
      });
    }
  };
  const openCart = () => setIsCartOpen(true);
  const closeCart = () => setIsCartOpen(false);

  const cartItems = (cart?.items || []).map((item) => ({
    ...item,
    unit_price: Number(item.unit_price) || 0,
  }));

  const cartCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const subtotal = cartItems.reduce((acc, item) => acc + item.unit_price * item.quantity, 0);
  const taxTotal =
    typeof cart?.tax_total === "number" && cart.tax_total > 0
      ? cart.tax_total
      : Math.round(subtotal * 0.05);
  const total = subtotal + taxTotal;

  return (
    <CartContext.Provider
      value={{
        cart,
        cartItems,
        isCartOpen,
        clearCart,
        isLoading,
        addToCart,
        updateQuantity,
        removeItem,
        openCart,
        closeCart,
        cartCount,
        subtotal,
        taxTotal,
        total,
        updateCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
