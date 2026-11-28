"use client";
import React, { useContext } from "react";
import Link from "next/link";
import { useRouter as useNavigate } from "next/navigation";
import { Plus, Minus, Trash2, ShieldCheck, Truck, Sparkles } from "lucide-react";
import { CartContext } from "../../context/CartContext";
import { CurrencyContext } from "../../context/CurrencyContext";

const Cart = () => {
  const { cartItems, removeItem, updateQuantity, subtotal, taxTotal, total, cartCount, isLoading } =
    useContext(CartContext);
  const { formatAmount } = useContext(CurrencyContext);
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <div className="container mx-auto pt-12 md:pt-16 pb-24 px-4 sm:px-6 lg:px-8 min-h-screen">
        <div className="max-w-4xl mx-auto space-y-4 animate-pulse">
          <div className="h-10 bg-black/5 w-64 mx-auto mb-10" />
          {[1, 2].map((n) => (
            <div key={n} className="h-32 bg-black/5 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (cartItems.length === 0) {
    return (
      <div className="container mx-auto text-center pt-16 md:pt-24 pb-20 min-h-screen px-4">
        <h1 className="text-3xl md:text-5xl font-display text-shibumi-black mb-4">
          Your Cart is Empty
        </h1>
        <p className="font-body text-sm text-shibumi-dark-gray/60 mb-8 max-w-sm mx-auto">
          Explore our handcrafted rugs and discover the perfect centerpiece for your room.
        </p>

        <button
          type="button"
          onClick={() => navigate.push("/catalog")}
          className="bg-shibumi-black text-white font-body text-[10px] uppercase tracking-widest py-4 px-10 rounded-none hover:bg-shibumi-maroon transition-colors cursor-pointer"
        >
          Continue Shopping
        </button>
      </div>
    );
  }

  return (
    <div className="container mx-auto pt-10 md:pt-14 pb-24 md:pb-32 px-4 sm:px-6 lg:px-8 min-h-screen">
      <h1 className="font-display text-4xl md:text-6xl text-shibumi-black mb-12 text-center leading-tight">
        Your Shopping <span className="italic">Cart</span>
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <div className="space-y-4">
            {cartItems.map((item) => {
              const productHref = item.product_id ? `/purchase/${item.product_id}` : "/catalog";
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-4 bg-white border-b border-shibumi-black/10 p-5 sm:p-6"
                >
                  <Link href={productHref} className="shrink-0">
                    <img
                      src={
                        item.thumbnail ||
                        "https://placehold.co/128x128/f8f8f8/333333?text=No+Image"
                      }
                      alt={item.title || "Handcrafted rug"}
                      className="w-24 h-24 sm:w-32 sm:h-32 object-cover rounded-none bg-[#f7f7f7]"
                    />
                  </Link>
                  <div className="flex-grow min-w-0 sm:ml-4">
                    <Link
                      href={productHref}
                      className="font-display text-2xl text-shibumi-black hover:text-shibumi-maroon transition-colors block truncate"
                    >
                      {item.title}
                    </Link>
                    {(item.variant?.title || item.variant_title) &&
                      (item.variant?.title || item.variant_title) !== "Default Variant" && (
                        <p className="font-body text-[10px] uppercase tracking-widest text-shibumi-dark-gray/60 mt-2">
                          Size / Variant: {item.variant?.title || item.variant_title}
                        </p>
                      )}
                    <p className="font-body text-sm font-medium text-shibumi-maroon mt-3">
                      {formatAmount(item.unit_price)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 sm:gap-6">
                    <div className="flex items-center border border-shibumi-black/20 rounded-none">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="p-3 text-shibumi-black hover:bg-shibumi-light-gray transition-colors disabled:opacity-50 cursor-pointer"
                        disabled={item.quantity <= 1}
                      >
                        <Minus size={14} />
                      </button>
                      <span className="px-5 font-body text-sm">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                        aria-label="Increase quantity"
                        className="p-3 text-shibumi-black hover:bg-shibumi-light-gray transition-colors cursor-pointer"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id, item.title)}
                      aria-label={`Remove ${item.title || "item"}`}
                      className="text-shibumi-black/40 hover:text-shibumi-maroon transition-colors cursor-pointer"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                  <div className="font-body text-sm font-medium text-right w-28 ml-4 hidden sm:block text-shibumi-black">
                    {formatAmount(item.unit_price * item.quantity)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-1">
          <div className="bg-shibumi-light-gray/30 border border-shibumi-black/5 rounded-none p-6 sm:p-8 sticky top-24">
            <h2 className="font-display text-3xl text-shibumi-black border-b border-shibumi-black/10 pb-6 mb-6">
              Order Summary
            </h2>
            <div className="flex justify-between items-center my-4">
              <span className="font-body text-xs uppercase tracking-widest text-shibumi-dark-gray/60">
                Subtotal ({cartCount} {cartCount === 1 ? "item" : "items"})
              </span>
              <span className="font-body text-sm text-shibumi-black">
                {formatAmount(subtotal)}
              </span>
            </div>
            <div className="flex justify-between items-center mb-4">
              <span className="font-body text-xs uppercase tracking-widest text-shibumi-dark-gray/60">
                Estimated Tax (5% GST)
              </span>
              <span className="font-body text-sm text-shibumi-black">
                {formatAmount(taxTotal)}
              </span>
            </div>
            <div className="flex justify-between items-center mb-6">
              <span className="font-body text-xs uppercase tracking-widest text-shibumi-dark-gray/60">
                Shipping
              </span>
              <span className="font-body text-sm text-shibumi-maroon">COMPLIMENTARY</span>
            </div>
            <div className="flex justify-between items-center border-t border-shibumi-black/10 pt-6 mt-6">
              <span className="font-display text-2xl text-shibumi-black">Total</span>
              <span className="font-body text-xl font-medium text-shibumi-black">
                {formatAmount(total)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigate.push("/checkout")}
              className="w-full bg-shibumi-black text-white font-body text-[10px] uppercase tracking-widest py-5 mt-8 rounded-none hover:bg-shibumi-maroon transition-colors cursor-pointer"
            >
              Proceed to Checkout
            </button>

            <div className="mt-6 pt-5 border-t border-black/8 space-y-2.5 text-[11px] font-body text-black/60">
              <div className="flex items-center gap-2">
                <ShieldCheck size={14} className="text-[#7A0C13] shrink-0" />
                <span>Certificate of authenticity included</span>
              </div>
              <div className="flex items-center gap-2">
                <Truck size={14} className="text-[#7A0C13] shrink-0" />
                <span>Insured door-to-door global shipping</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles size={14} className="text-[#7A0C13] shrink-0" />
                <span>
                  Want bespoke dimensions?{" "}
                  <Link href="/rug-studio" className="text-[#7A0C13] underline">
                    Customise in Rug Studio
                  </Link>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Cart;
