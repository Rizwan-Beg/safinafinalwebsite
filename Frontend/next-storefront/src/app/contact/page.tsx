"use client";

import React, { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { useCms } from "../../context/CmsContext";
import {
  MapPin,
  Mail,
  Phone,
  Clock,
  Send,
  ArrowRight,
  Sparkles,
  Truck,
  MessageSquare,
  CheckCircle2,
} from "lucide-react";

const ENQUIRY_TOPICS = [
  "Bespoke Rug Commission",
  "Catalog & Sizing Advice",
  "Trade & Architect Collaboration",
  "Order & Shipping Support",
  "Cleaning & Restoration",
];

export default function ContactPage() {
  const { page } = useCms();
  const contactCms = page?.contact || {};
  const topics = contactCms.topics?.length ? contactCms.topics : ENQUIRY_TOPICS;
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    topic: topics[0],
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.message.trim()) {
      toast.error("Please complete your name, email, and message.");
      return;
    }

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
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          message: `[${formData.topic}] ${formData.message.trim()}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send message.");
      setSubmitted(true);
      setFormData({
        name: "",
        email: "",
        phone: "",
        topic: ENQUIRY_TOPICS[0],
        message: "",
      });
      toast.success("Your enquiry has been sent to our concierge.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Unable to send message right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#fcfbf9] min-h-screen pt-10 sm:pt-14 pb-24">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 lg:px-12">
        {/* Editorial Page Header */}
        <header className="text-center max-w-2xl mx-auto mb-10 sm:mb-14">
          <p className="font-body text-[10px] uppercase tracking-[0.38em] text-[#7A0C13] font-medium mb-3">
            Private Client Care
          </p>
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl text-[#171717] tracking-tight leading-[1.05] mb-4">
            Contact Safina Atelier
          </h1>
          <div className="w-16 h-px bg-[#7A0C13]/30 mx-auto mb-5" />
          <p className="font-body text-sm sm:text-base text-[#555] leading-relaxed font-light">
            Whether you are commissioning bespoke rug dimensions, collaborating on an architectural residence, or seeking specialist carpet care, our atelier concierge is ready to assist.
          </p>
        </header>

        {/* Concierge Pillars */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10 sm:mb-12">
          <div className="bg-white border border-black/[0.07] px-5 py-4 flex items-center gap-3.5">
            <MessageSquare size={18} className="text-[#7A0C13] shrink-0" />
            <div>
              <p className="font-body text-[10px] uppercase tracking-[0.18em] text-[#171717] font-semibold">
                Direct Response
              </p>
              <p className="font-body text-xs text-[#696969] mt-0.5">
                Replies within 24 business hours
              </p>
            </div>
          </div>
          <div className="bg-white border border-black/[0.07] px-5 py-4 flex items-center gap-3.5">
            <Sparkles size={18} className="text-[#7A0C13] shrink-0" />
            <div>
              <p className="font-body text-[10px] uppercase tracking-[0.18em] text-[#171717] font-semibold">
                Bespoke Weaving
              </p>
              <p className="font-body text-xs text-[#696969] mt-0.5">
                Custom sizes, yarns &amp; trade quotes
              </p>
            </div>
          </div>
          <div className="bg-white border border-black/[0.07] px-5 py-4 flex items-center gap-3.5">
            <Truck size={18} className="text-[#7A0C13] shrink-0" />
            <div>
              <p className="font-body text-[10px] uppercase tracking-[0.18em] text-[#171717] font-semibold">
                Worldwide Delivery
              </p>
              <p className="font-body text-xs text-[#696969] mt-0.5">
                Insured dispatch to 50+ countries
              </p>
            </div>
          </div>
        </div>

        {/* Asymmetric Split Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[5fr_7fr] gap-8 lg:gap-10 items-stretch">
          {/* Left: Dark Editorial Concierge Card */}
          <aside className="bg-[#171717] text-white p-7 sm:p-9 lg:p-10 flex flex-col justify-between min-w-0">
            <div>
              <span className="font-body text-[10px] uppercase tracking-[0.3em] text-[#F5E1E3]/70 block mb-2">
                Est. 1970 · India
              </span>
              <h2 className="font-display text-3xl text-white border-b border-white/15 pb-5 mb-7">
                Atelier Concierge
              </h2>

              <div className="space-y-6 font-body text-sm">
                <div className="flex items-start gap-4">
                  <MapPin size={18} className="text-[#F5E1E3] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-white/50 mb-1">
                      Atelier &amp; Showroom
                    </p>
                    <p className="text-white/90 leading-relaxed font-light">
                      Safina Atelier &amp; Heritage Center
                      <br />
                      Bhadohi &amp; New Delhi, India
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <Phone size={18} className="text-[#F5E1E3] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-white/50 mb-1">
                      Phone / WhatsApp
                    </p>
                    <a
                      href="tel:+919953662052"
                      className="text-white/90 hover:text-[#F5E1E3] transition-colors font-light"
                    >
                      +91 99536 62052
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <Mail size={18} className="text-[#F5E1E3] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-white/50 mb-1">
                      Email Concierge
                    </p>
                    <a
                      href="mailto:safinacarpets@yahoo.com"
                      className="text-white/90 hover:text-[#F5E1E3] transition-colors font-light break-all"
                    >
                      safinacarpets@yahoo.com
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <Clock size={18} className="text-[#F5E1E3] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-white/50 mb-1">
                      Consultation Hours
                    </p>
                    <p className="text-white/90 font-light">
                      Monday – Saturday, 10:00 AM – 7:00 PM IST
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-8 mt-8 border-t border-white/15 space-y-3">
              <Link
                href="/appointment"
                className="flex items-center justify-between w-full px-5 py-3.5 bg-[#7A0C13] text-white text-[10px] font-body uppercase tracking-[0.2em] hover:bg-[#961119] transition-colors"
              >
                <span>Book Video Consultation</span>
                <ArrowRight size={14} />
              </Link>
              <Link
                href="/rug-studio"
                className="flex items-center justify-between w-full px-5 py-3.5 border border-white/25 text-white/90 text-[10px] font-body uppercase tracking-[0.2em] hover:bg-white hover:text-[#171717] transition-colors"
              >
                <span>Customize in Rug Studio</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </aside>

          {/* Right: Structured Enquiry Form */}
          <div className="bg-white border border-black/[0.08] p-7 sm:p-9 lg:p-10 shadow-xs min-w-0">
            <h2 className="font-display text-3xl text-[#171717] mb-2">
              Send an Enquiry
            </h2>
            <p className="font-body text-xs sm:text-sm text-[#696969] mb-8 font-light">
              Share your room dimensions, preferred colourway, or order reference and a senior consultant will respond personally.
            </p>

            {submitted ? (
              <div className="py-12 px-6 text-center border border-emerald-200 bg-emerald-50/70 space-y-4">
                <CheckCircle2 size={36} className="text-emerald-700 mx-auto" strokeWidth={1.5} />
                <h3 className="font-display text-2xl text-[#171717]">
                  Thank You for Reaching Out
                </h3>
                <p className="font-body text-sm text-[#555] max-w-md mx-auto leading-relaxed">
                  Your enquiry has been received by the Safina Atelier concierge. We will reply by email within 24 business hours.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="mt-2 inline-flex items-center gap-2 border border-[#171717] px-6 py-3 font-body text-[10px] uppercase tracking-[0.2em] text-[#171717] hover:bg-[#171717] hover:text-white transition-colors cursor-pointer"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <label
                    htmlFor="contact-topic"
                    className="block font-body text-[10px] uppercase tracking-[0.2em] text-[#696969] mb-2"
                  >
                    Nature of Enquiry
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ENQUIRY_TOPICS.map((topic) => {
                      const active = formData.topic === topic;
                      return (
                        <button
                          key={topic}
                          type="button"
                          onClick={() => setFormData({ ...formData, topic })}
                          className={`px-3.5 py-2 text-[10px] font-body uppercase tracking-[0.14em] border transition-colors cursor-pointer ${
                            active
                              ? "bg-[#7A0C13] border-[#7A0C13] text-white"
                              : "bg-[#faf8f5] border-black/10 text-[#444] hover:border-[#7A0C13]/50"
                          }`}
                        >
                          {topic}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block font-body text-[10px] uppercase tracking-[0.2em] text-[#696969] mb-2"
                    >
                      Full Name *
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="Your full name"
                      className="w-full bg-[#fcfbf9] border border-black/15 px-4 py-3 text-sm font-body text-[#171717] focus:outline-none focus:border-[#7A0C13] focus:bg-white transition-colors"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block font-body text-[10px] uppercase tracking-[0.2em] text-[#696969] mb-2"
                    >
                      Email Address *
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="you@example.com"
                      className="w-full bg-[#fcfbf9] border border-black/15 px-4 py-3 text-sm font-body text-[#171717] focus:outline-none focus:border-[#7A0C13] focus:bg-white transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contact-phone"
                    className="block font-body text-[10px] uppercase tracking-[0.2em] text-[#696969] mb-2"
                  >
                    Phone / WhatsApp (Optional)
                  </label>
                  <input
                    id="contact-phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 or international number"
                    className="w-full bg-[#fcfbf9] border border-black/15 px-4 py-3 text-sm font-body text-[#171717] focus:outline-none focus:border-[#7A0C13] focus:bg-white transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-message"
                    className="block font-body text-[10px] uppercase tracking-[0.2em] text-[#696969] mb-2"
                  >
                    Project or Enquiry Details *
                  </label>
                  <textarea
                    id="contact-message"
                    rows={5}
                    required
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder="Share room dimensions (e.g. 8×10 ft), preferred materials, or order ID..."
                    className="w-full bg-[#fcfbf9] border border-black/15 px-4 py-3 text-sm font-body text-[#171717] focus:outline-none focus:border-[#7A0C13] focus:bg-white transition-colors resize-none"
                  />
                </div>

                <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-3 bg-[#171717] text-white font-body text-[10px] uppercase tracking-[0.25em] px-10 py-4 hover:bg-[#7A0C13] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Send size={14} />
                    <span>{submitting ? "Sending..." : "Send Enquiry"}</span>
                  </button>
                  <span className="font-body text-[11px] text-[#696969]">
                    Private &amp; confidential concierge correspondence
                  </span>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
