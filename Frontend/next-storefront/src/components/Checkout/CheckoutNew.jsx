"use client";
import React, { useState, useContext, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { AuthContext } from "../../context/AuthContext";
import { CartContext } from "../../context/CartContext";
import { CurrencyContext } from "../../context/CurrencyContext";
import { getCustomerAddresses, getStoredToken } from "../../lib/medusa-auth";
import toast from "react-hot-toast";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, Truck, CreditCard, ChevronRight, Lock, ArrowLeft, ShoppingBag } from "lucide-react";
import gsap from "gsap";
import Link from "next/link";

const COUNTRY_CODES = {
  India: "in",
  "United States": "us",
  "United Kingdom": "gb",
  "United Arab Emirates": "ae",
  Canada: "ca",
  Australia: "au",
  Germany: "de",
  France: "fr",
  Singapore: "sg",
};

const loadRazorpayScript = () => {
  if (typeof window !== "undefined" && window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

const CheckoutNew = () => {
  const router = useRouter();
  const { user, isLoading: authLoading } = useContext(AuthContext);
  const {
    cart,
    cartItems,
    isLoading: cartLoading,
    subtotal,
    taxTotal,
    total,
    clearCart,
    updateCart,
  } = useContext(CartContext);
  const { currency, formatAmount } = useContext(CurrencyContext);

  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [phone, setPhone] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [country, setCountry] = useState("India");
  const [errors, setErrors] = useState({});
  const [isProcessing, setIsProcessing] = useState(false);

  const indianStates = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
    "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
    "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands",
    "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh",
    "Lakshadweep", "Puducherry",
  ];

  const titleRef = useRef(null);

  // Enforce authentication once auth state finishes resolving
  useEffect(() => {
    if (!authLoading && !user) {
      toast.error("Please sign in to complete your purchase.");
      router.replace("/login?redirect=/checkout");
    }
  }, [authLoading, user, router]);

  // Animate header and prefill saved default shipping address if present
  useEffect(() => {
    if (titleRef.current) {
      gsap.fromTo(
        titleRef.current,
        { opacity: 0, y: 24 },
        { opacity: 1, y: 0, duration: 0.9, ease: "power3.out" }
      );
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    getCustomerAddresses()
      .then((list) => {
        const def = list.find((a) => a.is_default_shipping) || list[0];
        if (!def) return;
        setAddress((prev) => prev || def.address_1 || "");
        setCity((prev) => prev || def.city || "");
        setState((prev) => prev || def.province || "");
        setPostalCode((prev) => prev || def.postal_code || "");
        setPhone((prev) => prev || def.phone || user.phone || "");
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    const syncRegion = async () => {
      try {
        if (cart?.id && !cart?.region_id) {
          const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
          const res = await fetch(`${medusaUrl}/store/regions`, {
            headers: {
              "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
            },
            signal: AbortSignal.timeout(15000),
          });
          if (res.ok) {
            const { regions } = await res.json();
            if (regions?.[0]?.id) {
              await updateCart({ region_id: regions[0].id });
            }
          }
        }
      } catch (err) {
        console.warn("Region check note:", err);
      }
    };
    syncRegion();
  }, [cart?.id, cart?.region_id]);

  const placeOrderHandler = async (e) => {
    e.preventDefault();

    if (!cart?.id || cartItems.length === 0) {
      toast.error("Your shopping bag is empty.");
      return;
    }

    const newErrors = {};
    if (!address?.trim()) newErrors.address = "Street address is required.";
    if (!city?.trim()) newErrors.city = "City is required.";
    if (!state?.trim()) newErrors.state = "State / Province is required.";

    const cleanPhone = (phone || "").replace(/[\s\-()]/g, "");
    if (!cleanPhone || !/^\+?[0-9]{7,16}$/.test(cleanPhone)) {
      newErrors.phone = "Valid contact phone number is required (min 7 digits).";
    }

    if (!postalCode || !/^[a-zA-Z0-9\s\-]{3,10}$/.test(postalCode.trim())) {
      newErrors.postalCode = "Valid postal / ZIP code is required.";
    }

    if (!country?.trim()) newErrors.country = "Country is required.";
    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      toast.error("Please ensure all fields are correctly filled.");
      return;
    }

    setIsProcessing(true);

    try {
      const isRazorpayLoaded = await loadRazorpayScript();
      if (!isRazorpayLoaded) {
        toast.error("Payment gateway unavailable. Please try again.");
        setIsProcessing(false);
        return;
      }

      const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
      const token = getStoredToken();
      const orderRes = await fetch(`${medusaUrl}/store/razorpay-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ cart_id: cart.id }),
        signal: AbortSignal.timeout(25000),
      });
      const orderData = await orderRes.json().catch(() => ({}));

      if (!orderRes.ok || !orderData.order_id) {
        toast.error(orderData.error || "Failed to initialize payment order.");
        setIsProcessing(false);
        return;
      }

      const razorpayKey = orderData.key_id || process.env.NEXT_PUBLIC_RAZORPAY_KEY;
      if (!razorpayKey) {
        toast.error("Payment gateway key is not configured.");
        setIsProcessing(false);
        return;
      }

      const countryCode = (COUNTRY_CODES[country] || "in").toLowerCase();
      const fullName =
        user?.name || `${user?.firstName || ""} ${user?.lastName || ""}`.trim() || "";

      const options = {
        key: razorpayKey,
        amount: orderData.amount,
        currency: orderData.currency || "INR",
        name: "Safina Carpets",
        description: "Luxury Heritage Purchase",
        image: "/logo.jpg",
        order_id: orderData.order_id,
        prefill: {
          name: fullName,
          email: user?.email || "",
          contact: phone,
        },
        notes: {
          address,
          city,
          state,
          postalCode,
        },
        handler: async function (response) {
          try {
            setIsProcessing(true);
            const currentToken = getStoredToken();
            const verifyRes = await fetch(`${medusaUrl}/store/razorpay-verify`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
                ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
              },
              signal: AbortSignal.timeout(30000),
              body: JSON.stringify({
                cart_id: cart.id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature,
                shipping_address: {
                  first_name: user?.firstName || fullName.split(" ")[0] || "Customer",
                  last_name: user?.lastName || fullName.split(" ").slice(1).join(" ") || "Client",
                  address_1: address.trim(),
                  city: city.trim(),
                  province: state.trim(),
                  postal_code: postalCode.trim(),
                  phone: phone.trim(),
                  country_code: countryCode,
                },
              }),
            });

            const verifyData = await verifyRes.json().catch(() => ({}));

            if (verifyRes.ok && verifyData.success) {
              toast.success(
                `Your Safina masterpiece is confirmed! Order #${verifyData.display_id}`
              );
              clearCart();
              router.push(
                `/order-confirmed?order=${encodeURIComponent(verifyData.display_id || "")}`
              );
            } else {
              toast.error(
                verifyData.error ||
                  "Payment captured, but order confirmation failed. Please contact concierge."
              );
            }
          } catch (err) {
            console.error("Verification error:", err);
            toast.error("An error occurred while finalizing your order.");
          } finally {
            setIsProcessing(false);
          }
        },
        theme: { color: "#860a0c" },
        modal: {
          ondismiss: () => {
            toast.error("Payment cancelled.");
            setIsProcessing(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", function (response) {
        toast.error("Payment failed: " + (response.error?.description || "Please try again."));
        setIsProcessing(false);
      });
      rzp.open();
    } catch (err) {
      console.error("Payment error:", err);
      toast.error("Could not initiate payment. Please try again.");
      setIsProcessing(false);
    }
  };

  if (authLoading || cartLoading) {
    return (
      <div className="bg-shibumi-white min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#7A0C13]/25 border-t-[#7A0C13] rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) return null;

  if (cartItems.length === 0) {
    return (
      <div className="bg-shibumi-white min-h-screen flex flex-col items-center justify-center px-6 text-center">
        <ShoppingBag size={40} strokeWidth={1} className="text-[#7A0C13]/40 mb-4" />
        <h1 className="font-display text-3xl md:text-5xl text-shibumi-black mb-3">
          Your Shopping Bag is Empty
        </h1>
        <p className="font-body text-sm text-shibumi-dark-gray/60 max-w-md mb-8">
          Select a handcrafted rug from our collection before proceeding to checkout.
        </p>
        <Link
          href="/catalog"
          className="bg-shibumi-black text-white font-body text-[10px] uppercase tracking-[0.25em] py-4 px-10 hover:bg-shibumi-maroon transition-colors"
        >
          Browse Collection
        </Link>
      </div>
    );
  }

  const grandTotal = total || subtotal;

  return (
    <div className="bg-shibumi-white min-h-screen pb-24 md:pb-32">
      {/* Slim full-bleed premium banner header */}
      <div
        ref={titleRef}
        className="w-full bg-shibumi-black py-5 px-6 mb-8 md:mb-12 flex items-center justify-between"
      >
        <Link
          href="/catalog"
          className="flex items-center gap-2 font-body text-[9px] uppercase tracking-widest text-white/60 hover:text-white transition-colors"
        >
          <ArrowLeft size={10} /> Gallery
        </Link>
        <div className="text-center min-w-0 px-2">
          <p className="font-body text-[8px] uppercase tracking-[0.35em] sm:tracking-[0.65em] text-shibumi-maroon/90 mb-0.5">
            Concierge
          </p>
          <h1 className="font-display text-lg sm:text-xl md:text-2xl text-white leading-tight tracking-wider sm:tracking-widest italic truncate">
            Finalizing Your Selection
          </h1>
        </div>
        <div className="flex items-center gap-1 font-body text-[9px] uppercase tracking-widest text-white/60">
          <Lock size={10} /> Secure
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 md:px-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
          {/* Form Side */}
          <div className="lg:col-span-7">
            <form onSubmit={placeOrderHandler} className="space-y-10">
              <section>
                <div className="flex items-center gap-4 mb-8">
                  <div className="w-10 h-10 rounded-full bg-shibumi-maroon text-white flex items-center justify-center font-display text-lg">
                    1
                  </div>
                  <h2 className="font-display text-2xl text-shibumi-maroon uppercase tracking-wider">
                    Shipping Details
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                  <div className="md:col-span-2">
                    <label className="block font-body text-[10px] uppercase tracking-widest text-shibumi-maroon/70 mb-2">
                      Street Address
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className={`w-full bg-white border-b-2 py-3.5 px-1 text-shibumi-dark-gray focus:outline-none transition-smooth ${
                        errors.address
                          ? "border-red-500"
                          : "border-shibumi-maroon/15 focus:border-shibumi-maroon"
                      }`}
                      placeholder="House / Flat No., Street, Landmark"
                    />
                    {errors.address && (
                      <p className="text-red-500 text-[10px] mt-1 uppercase tracking-tighter">
                        {errors.address}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block font-body text-[10px] uppercase tracking-widest text-shibumi-maroon/70 mb-2">
                      City
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className={`w-full bg-white border-b-2 py-3.5 px-1 text-shibumi-dark-gray focus:outline-none transition-smooth ${
                        errors.city
                          ? "border-red-500"
                          : "border-shibumi-maroon/15 focus:border-shibumi-maroon"
                      }`}
                      placeholder="e.g. New Delhi"
                    />
                    {errors.city && (
                      <p className="text-red-500 text-[10px] mt-1 uppercase tracking-tighter">
                        {errors.city}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block font-body text-[10px] uppercase tracking-widest text-shibumi-maroon/70 mb-2">
                      State / Province
                    </label>
                    {country === "India" ? (
                      <select
                        value={state}
                        onChange={(e) => setState(e.target.value)}
                        className={`w-full bg-white border-b-2 py-3.5 px-1 text-shibumi-dark-gray focus:outline-none transition-smooth ${
                          errors.state
                            ? "border-red-500"
                            : "border-shibumi-maroon/15 focus:border-shibumi-maroon"
                        }`}
                      >
                        <option value="">Select State</option>
                        {indianStates.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={state}
                        onChange={(e) => setState(e.target.value)}
                        className={`w-full bg-white border-b-2 py-3.5 px-1 text-shibumi-dark-gray focus:outline-none transition-smooth ${
                          errors.state
                            ? "border-red-500"
                            : "border-shibumi-maroon/15 focus:border-shibumi-maroon"
                        }`}
                        placeholder="e.g. California / London"
                      />
                    )}
                    {errors.state && (
                      <p className="text-red-500 text-[10px] mt-1 uppercase tracking-tighter">
                        {errors.state}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block font-body text-[10px] uppercase tracking-widest text-shibumi-maroon/70 mb-2">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className={`w-full bg-white border-b-2 py-3.5 px-1 text-shibumi-dark-gray focus:outline-none transition-smooth ${
                        errors.phone
                          ? "border-red-500"
                          : "border-shibumi-maroon/15 focus:border-shibumi-maroon"
                      }`}
                      placeholder="+91 or international number"
                    />
                    {errors.phone && (
                      <p className="text-red-500 text-[10px] mt-1 uppercase tracking-tighter">
                        {errors.phone}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block font-body text-[10px] uppercase tracking-widest text-shibumi-maroon/70 mb-2">
                      Postal / ZIP Code
                    </label>
                    <input
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      className={`w-full bg-white border-b-2 py-3.5 px-1 text-shibumi-dark-gray focus:outline-none transition-smooth ${
                        errors.postalCode
                          ? "border-red-500"
                          : "border-shibumi-maroon/15 focus:border-shibumi-maroon"
                      }`}
                      placeholder="Postal / ZIP code"
                    />
                    {errors.postalCode && (
                      <p className="text-red-500 text-[10px] mt-1 uppercase tracking-tighter">
                        {errors.postalCode}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <label className="block font-body text-[10px] uppercase tracking-widest text-shibumi-maroon/70 mb-2">
                      Country / Region
                    </label>
                    <div className="w-full bg-shibumi-light-gray/40 border-b-2 border-shibumi-maroon/15 py-3.5 px-3 text-shibumi-dark-gray text-sm">
                      🇮🇳 India (Domestic Delivery)
                    </div>
                  </div>
                </div>
              </section>

              <section>
                <div className="flex items-center gap-4 mb-8">
                  <div className="w-10 h-10 rounded-full bg-shibumi-maroon/10 text-shibumi-maroon flex items-center justify-center font-display text-lg">
                    2
                  </div>
                  <h2 className="font-display text-2xl text-shibumi-maroon uppercase tracking-wider">
                    Payment Method
                  </h2>
                </div>
                <div className="p-8 border-2 border-shibumi-maroon rounded-2xl flex items-center justify-between bg-shibumi-maroon/5 group transition-smooth cursor-default">
                  <div className="flex items-center gap-6">
                    <div className="w-12 h-12 rounded-full bg-shibumi-maroon text-white flex items-center justify-center">
                      <CreditCard size={24} />
                    </div>
                    <div>
                      <p className="font-display text-xl text-shibumi-maroon">Razorpay Secure</p>
                      <p className="font-body text-xs text-shibumi-maroon/70">
                        UPI, Cards, NetBanking & Wallets (INR)
                      </p>
                    </div>
                  </div>
                  <Lock className="text-shibumi-maroon/50" size={20} />
                </div>
              </section>

              <button
                type="submit"
                disabled={isProcessing}
                className="w-full bg-shibumi-black text-white py-6 rounded-none font-body text-[10px] uppercase tracking-[0.4em] transition-smooth hover:bg-shibumi-maroon disabled:bg-shibumi-black/30 disabled:cursor-not-allowed flex items-center justify-center gap-4 group cursor-pointer"
              >
                {isProcessing ? (
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                    className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full"
                  />
                ) : (
                  <>
                    Confirm & Pay {formatAmount(grandTotal)}
                    <ChevronRight size={14} className="transition-transform group-hover:translate-x-2" />
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Sidebar Side */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-[2rem] p-8 md:p-10 shadow-2xl shadow-shibumi-maroon/5 border border-shibumi-maroon/5 sticky top-12">
              <h3 className="font-display text-2xl text-shibumi-maroon mb-8 border-b border-shibumi-maroon/10 pb-6 uppercase tracking-widest">
                Order Summary
              </h3>

              <div className="max-h-[40vh] overflow-y-auto mb-8 pr-2 space-y-6 custom-scrollbar">
                <AnimatePresence>
                  {cartItems.map((item) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex gap-5 items-center"
                    >
                      <div className="w-20 h-24 bg-shibumi-light-gray rounded-lg overflow-hidden shrink-0">
                        <img
                          src={
                            item.thumbnail ||
                            "https://placehold.co/160x200/f7f7f7/7a0c13?text=Safina"
                          }
                          alt={item.title || "Handcrafted rug"}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-display text-sm text-shibumi-dark-gray line-clamp-1 uppercase">
                          {item.title}
                        </h4>
                        <p className="font-body text-[10px] text-shibumi-dark-gray/60 uppercase tracking-widest mt-1">
                          Quantity: {item.quantity}
                        </p>
                        <p className="font-body text-sm text-shibumi-maroon mt-2">
                          {formatAmount(item.unit_price * item.quantity)}
                        </p>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              <div className="space-y-4 border-t border-shibumi-maroon/10 pt-8">
                <div className="flex justify-between text-shibumi-dark-gray/70 font-body text-[10px] uppercase tracking-widest">
                  <span>Subtotal</span>
                  <span>{formatAmount(subtotal)}</span>
                </div>
                <div className="flex justify-between text-shibumi-dark-gray/70 font-body text-[10px] uppercase tracking-widest">
                  <span>Tax (5% GST)</span>
                  <span>{formatAmount(taxTotal)}</span>
                </div>
                <div className="flex justify-between text-shibumi-dark-gray/70 font-body text-[10px] uppercase tracking-widest">
                  <span>Shipping</span>
                  <span className="text-shibumi-maroon font-medium italic">Complimentary</span>
                </div>
                <div className="flex justify-between items-end pt-6 border-t border-shibumi-maroon/10 mt-6">
                  <span className="font-display text-2xl text-shibumi-black uppercase tracking-widest">
                    Total
                  </span>
                  <div className="text-right">
                    <p className="text-4xl font-display text-shibumi-black">
                      {formatAmount(grandTotal)}
                    </p>
                    <p className="text-[9px] font-body text-shibumi-dark-gray/55 uppercase tracking-widest mt-1">
                      {currency !== "INR"
                        ? `Settled securely in INR (₹${Math.round(grandTotal).toLocaleString("en-IN")})`
                        : "Inclusive of all taxes"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-4 border-t border-shibumi-maroon/5 pt-8">
                <div className="flex flex-col items-center text-center gap-2">
                  <ShieldCheck size={20} className="text-shibumi-maroon/60" />
                  <span className="text-[8px] font-body uppercase tracking-widest text-shibumi-dark-gray/60">
                    Secure
                  </span>
                </div>
                <div className="flex flex-col items-center text-center gap-2">
                  <Truck size={20} className="text-shibumi-maroon/60" />
                  <span className="text-[8px] font-body uppercase tracking-widest text-shibumi-dark-gray/60">
                    Insured
                  </span>
                </div>
                <div className="flex flex-col items-center text-center gap-2">
                  <Lock size={20} className="text-shibumi-maroon/60" />
                  <span className="text-[8px] font-body uppercase tracking-widest text-shibumi-dark-gray/60">
                    Encrypted
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(134, 10, 12, 0.1);
          border-radius: 10px;
        }
      `}</style>
    </div>
  );
};

export default CheckoutNew;
