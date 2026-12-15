"use client";

import React, { Suspense, useState, useContext } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { CheckCircle2, Star, ArrowRight, Package, Sparkles, Send } from "lucide-react";
import toast from "react-hot-toast";
import { AuthContext } from "../../context/AuthContext";

function OrderConfirmedContent() {
  const searchParams = useSearchParams();
  const orderNumber = searchParams.get("order") || "";
  const { user } = useContext(AuthContext);

  const [rating, setRating] = useState(5);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitted) return;

    setSubmitting(true);
    try {
      const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
      const res = await fetch(`${medusaUrl}/store/contact`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
        },
        body: JSON.stringify({
          type: "contact",
          name:
            user?.firstName || user?.first_name
              ? `${user.firstName || user.first_name} ${user.lastName || user.last_name || ""}`.trim()
              : user?.email || "Verified Buyer",
          email: user?.email || "customer@safinacarpets.com",
          message: `[Order Feedback${orderNumber ? ` #${orderNumber}` : ""} — ${rating}/5 Stars] ${
            feedback.trim() || "Rated shopping experience."
          }`,
        }),
      });

      if (!res.ok) {
        throw new Error("Could not submit feedback right now.");
      }

      setSubmitted(true);
      toast.success("Thank you for sharing your experience!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to submit feedback. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fcfbf9] py-16 sm:py-24 px-5 sm:px-8">
      <div className="max-w-3xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
          className="bg-white border border-shibumi-maroon/10 rounded-3xl p-8 sm:p-14 shadow-sm text-center"
        >
          <div className="w-16 h-16 rounded-full bg-shibumi-maroon/10 text-shibumi-maroon flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 size={34} strokeWidth={1.5} />
          </div>

          <span className="font-body text-[11px] uppercase tracking-[0.4em] text-shibumi-maroon block mb-3">
            Order Confirmed
          </span>
          <h1 className="font-display text-4xl sm:text-5xl text-shibumi-black mb-4">
            Thank You for Your Purchase
          </h1>

          {orderNumber && (
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#FFE5E6]/60 text-shibumi-maroon font-body text-xs uppercase tracking-[0.2em] mb-6">
              <Sparkles size={14} />
              Order #{orderNumber}
            </div>
          )}

          <p className="font-body text-shibumi-dark-gray/75 text-base sm:text-lg leading-relaxed max-w-xl mx-auto mb-10 font-light">
            Your Safina Carpets masterpiece is now being prepared by our atelier team. A confirmation
            with your order and tracking details has been sent to your email.
          </p>

          {/* Two Primary Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12">
            <Link
              href="/profile/orders"
              className="w-full sm:w-auto px-8 py-4 bg-shibumi-maroon text-white rounded-full font-body text-xs uppercase tracking-[0.22em] hover:bg-shibumi-maroon/90 transition-all inline-flex items-center justify-center gap-2.5 shadow-sm"
            >
              <Package size={16} />
              Check Order Status
            </Link>
            <Link
              href="/catalog"
              className="w-full sm:w-auto px-8 py-4 border border-shibumi-black/20 text-shibumi-black rounded-full font-body text-xs uppercase tracking-[0.22em] hover:bg-shibumi-black hover:text-white transition-all inline-flex items-center justify-center gap-2.5"
            >
              Explore More Rugs
              <ArrowRight size={16} />
            </Link>
          </div>

          {/* Website Experience Feedback Form */}
          <div className="border-t border-black/10 pt-10 text-left max-w-xl mx-auto">
            <div className="text-center mb-6">
              <h2 className="font-display text-2xl sm:text-3xl text-shibumi-black mb-2">
                Share Your Experience
              </h2>
              <p className="font-body text-xs sm:text-sm text-shibumi-dark-gray/65 font-light">
                How was your experience browsing and ordering on our website? Your feedback helps us improve.
              </p>
            </div>

            {submitted ? (
              <div className="p-6 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center space-y-2">
                <p className="font-display text-xl text-emerald-900">
                  Thank you for your feedback!
                </p>
                <p className="font-body text-xs text-emerald-800/80">
                  We truly appreciate you taking a moment to help us refine the Safina experience.
                </p>
              </div>
            ) : (
              <form onSubmit={handleFeedbackSubmit} className="space-y-5">
                <div className="flex flex-col items-center gap-2">
                  <span className="font-body text-[10px] uppercase tracking-[0.25em] text-shibumi-dark-gray/60">
                    Rate Your Experience
                  </span>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= (hoveredRating || rating);
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          onMouseEnter={() => setHoveredRating(star)}
                          onMouseLeave={() => setHoveredRating(0)}
                          aria-label={`Rate ${star} out of 5 stars`}
                          className="p-1.5 transition-transform hover:scale-110 cursor-pointer bg-transparent border-0"
                        >
                          <Star
                            size={26}
                            className={
                              active
                                ? "fill-shibumi-maroon text-shibumi-maroon"
                                : "text-gray-300"
                            }
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <textarea
                    rows={3}
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Tell us what you loved or anything we can make better..."
                    className="w-full rounded-xl border border-black/15 bg-[#fcfbf9] p-4 font-body text-sm text-shibumi-black placeholder:text-black/35 focus:outline-none focus:border-shibumi-maroon transition-colors"
                  />
                </div>

                <div className="text-center">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-8 py-3.5 bg-shibumi-black text-white rounded-full font-body text-[11px] uppercase tracking-[0.22em] hover:bg-shibumi-maroon transition-all inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <Send size={14} />
                    {submitting ? "Sending..." : "Submit Feedback"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default function OrderConfirmedPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#fcfbf9] flex items-center justify-center">
          <p className="font-body text-xs uppercase tracking-widest text-shibumi-dark-gray/60">
            Loading confirmation...
          </p>
        </div>
      }
    >
      <OrderConfirmedContent />
    </Suspense>
  );
}

