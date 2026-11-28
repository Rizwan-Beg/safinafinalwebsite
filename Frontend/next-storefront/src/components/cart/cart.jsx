"use client";

import React, { useContext, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X, Plus, Minus, Trash2, ShoppingBag, ShieldCheck, Truck, ArrowRight } from "lucide-react";
import { CartContext } from "../../context/CartContext";
import { CurrencyContext } from "../../context/CurrencyContext";

export default function CartDrawer() {
  const router = useRouter();
  const {
    cartItems,
    isCartOpen,
    closeCart,
    isLoading,
    updateQuantity,
    removeItem,
    subtotal,
    taxTotal,
    total,
    cartCount,
  } = useContext(CartContext);
  const { formatAmount } = useContext(CurrencyContext);

  useEffect(() => {
    if (!isCartOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeCart();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCartOpen, closeCart]);

  if (!isCartOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[1100] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity"
        onClick={closeCart}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside className="relative z-10 w-full max-w-md bg-white h-full flex flex-col shadow-2xl border-l border-black/10">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-black/10">
          <div>
            <p className="font-body text-[9px] uppercase tracking-[0.28em] text-[#7A0C13] font-semibold">
              Safina Selection
            </p>
            <h2 className="font-display text-2xl text-[#171717] font-normal">
              Shopping Bag ({cartCount})
            </h2>
          </div>
          <button
            type="button"
            onClick={closeCart}
            aria-label="Close shopping bag"
            className="p-2 text-black/50 hover:text-black transition-colors cursor-pointer"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {isLoading ? (
            <div className="space-y-4 animate-pulse">
              {[1, 2].map((n) => (
                <div key={n} className="flex gap-4 border-b border-black/5 pb-4">
                  <div className="w-20 h-24 bg-black/5 shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 bg-black/5 w-3/4" />
                    <div className="h-3 bg-black/5 w-1/2" />
                    <div className="h-4 bg-black/5 w-1/3 mt-3" />
                  </div>
                </div>
              ))}
            </div>
          ) : cartItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag size={36} strokeWidth={1} className="text-[#7A0C13]/40 mb-4" />
              <h3 className="font-display text-2xl text-[#171717] mb-2">
                Your Bag is Empty
              </h3>
              <p className="font-body text-xs text-[#696969] max-w-xs leading-relaxed mb-8">
                Discover hand-knotted wool and silk rugs crafted for discerning interiors.
              </p>
              <Link
                href="/catalog"
                onClick={closeCart}
                className="bg-[#171717] text-white font-body text-[10px] uppercase tracking-[0.22em] py-3.5 px-8 hover:bg-[#7A0C13] transition-colors"
              >
                Explore Collection
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-black/8">
              {cartItems.map((item) => {
                const detailHref = item.product_id ? `/purchase/${item.product_id}` : "/catalog";
                const variantLabel =
                  item.variant_title && item.variant_title !== "Default Variant"
                    ? item.variant_title
                    : item.variant?.title && item.variant?.title !== "Default Variant"
                    ? item.variant.title
                    : null;

                return (
                  <div key={item.id} className="py-5 first:pt-1 flex gap-4">
                    <Link href={detailHref} onClick={closeCart} className="shrink-0">
                      <img
                        src={
                          item.thumbnail ||
                          "https://placehold.co/160x200/f7f7f7/7a0c13?text=Safina"
                        }
                        alt={item.title || "Handcrafted rug"}
                        className="w-20 h-24 object-cover bg-[#f7f7f7] border border-black/5"
                      />
                    </Link>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={detailHref}
                            onClick={closeCart}
                            className="font-display text-lg leading-snug text-[#171717] hover:text-[#7A0C13] transition-colors line-clamp-2"
                          >
                            {item.title || item.product_title}
                          </Link>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id, item.title)}
                            aria-label={`Remove ${item.title || "item"}`}
                            className="text-black/35 hover:text-[#7A0C13] transition-colors p-1 shrink-0 cursor-pointer"
                          >
                            <Trash2 size={15} strokeWidth={1.5} />
                          </button>
                        </div>
                        {variantLabel && (
                          <p className="font-body text-[10px] uppercase tracking-[0.16em] text-[#696969] mt-1">
                            {variantLabel}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between mt-3">
                        <div className="inline-flex items-center border border-black/15">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            disabled={item.quantity <= 1}
                            aria-label="Decrease quantity"
                            className="p-2 text-black hover:bg-black/5 disabled:opacity-35 transition-colors cursor-pointer"
                          >
                            <Minus size={12} />
                          </button>
                          <span className="px-3 font-body text-xs text-[#171717]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="p-2 text-black hover:bg-black/5 transition-colors cursor-pointer"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                        <span className="font-body text-sm font-medium text-[#171717]">
                          {formatAmount(item.unit_price * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        {cartItems.length > 0 && (
          <div className="border-t border-black/10 px-6 py-5 bg-[#fafafa]">
            <div className="space-y-2 mb-4 text-xs font-body">
              <div className="flex justify-between text-[#696969]">
                <span>Subtotal</span>
                <span className="text-[#171717]">{formatAmount(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#696969]">
                <span>Estimated Tax (5% GST)</span>
                <span className="text-[#171717]">{formatAmount(taxTotal)}</span>
              </div>
              <div className="flex justify-between text-[#696969]">
                <span>Insured Shipping</span>
                <span className="text-[#7A0C13] font-medium">Complimentary</span>
              </div>
              <div className="flex justify-between items-baseline pt-2.5 border-t border-black/10">
                <span className="font-display text-xl text-[#171717]">Estimated Total</span>
                <span className="font-display text-2xl text-[#171717]">
                  {formatAmount(total)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-4 text-[9.5px] uppercase tracking-[0.14em] text-[#696969] mb-4">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck size={12} className="text-[#7A0C13]" /> Authentic Craft
              </span>
              <span className="text-black/20">·</span>
              <span className="inline-flex items-center gap-1">
                <Truck size={12} className="text-[#7A0C13]" /> Insured Delivery
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  closeCart();
                  router.push("/cart");
                }}
                className="border border-black/20 bg-white text-[#171717] font-body text-[10px] uppercase tracking-[0.2em] py-3.5 hover:border-black transition-colors cursor-pointer"
              >
                View Bag
              </button>
              <button
                type="button"
                onClick={() => {
                  closeCart();
                  router.push("/checkout");
                }}
                className="bg-[#7A0C13] text-white font-body text-[10px] uppercase tracking-[0.2em] py-3.5 hover:bg-[#5c080e] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Checkout</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
