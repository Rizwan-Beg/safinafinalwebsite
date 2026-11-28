"use client";
import React, { useState, useContext } from "react";
import Link from "next/link";
import { ArrowRight, Mail, Phone, MapPin, ChevronRight } from 'lucide-react';
import { FaInstagram, FaFacebookF, FaTwitter } from 'react-icons/fa';
import { useCms } from "../../context/CmsContext";
import toast from "react-hot-toast";
import "./Footer.css";

const Footer = () => {
  const { navigation } = useCms();
  const footerCms = navigation?.footer || {};
  const [email, setEmail] = useState('');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (!email.trim() || submitting) return;
    setSubmitting(true);
    try {
      const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
      const res = await fetch(`${medusaUrl}/store/contact`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "",
        },
        body: JSON.stringify({ type: "newsletter", email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to subscribe right now.");
      setIsSubscribed(true);
      setEmail('');
      toast.success("Thank you for joining the Safina inner circle.");
      setTimeout(() => setIsSubscribed(false), 4000);
    } catch (err) {
      toast.error(err?.message || "Subscription failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="footer-main bg-[#FFE5E6] text-[#4a0807] pt-16 sm:pt-24 pb-12 border-t border-red-200 relative z-40">
      <div className="max-w-[1400px] mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 xl:gap-12 mb-16 sm:mb-20">
          {/* Company Info */}
          <div className="lg:col-span-4 relative min-w-0">
            <h3 className="footer-logo font-serif text-3xl mb-8 tracking-wider text-[#4a0807]">{footerCms.brandName || "SAFINA CARPETS"}</h3>
            <p className="footer-description text-[#4a0807] font-light text-base leading-relaxed mb-10 max-w-md">
              {footerCms.description || "Crafting timeless elegance since generations. We preserve the heritage of Mughal-era artistry through premium handwoven rugs that tell a story of luxury and tradition."}
            </p>
            <div className="flex items-center gap-6 social-links mb-10">
              <a href={footerCms.socialLinks?.instagram || "https://instagram.com/safinacarpets"} target="_blank" rel="noopener noreferrer" className="social-icon group" aria-label="Instagram">
                <FaInstagram size={22} className="transition-transform group-hover:scale-110" />
              </a>
              <a href={footerCms.socialLinks?.facebook || "https://facebook.com/safinacarpets"} target="_blank" rel="noopener noreferrer" className="social-icon group" aria-label="Facebook">
                <FaFacebookF size={22} className="transition-transform group-hover:scale-110" />
              </a>
              <a href={footerCms.socialLinks?.twitter || "https://x.com/safinacarpets"} target="_blank" rel="noopener noreferrer" className="social-icon group" aria-label="Twitter">
                <FaTwitter size={22} className="transition-transform group-hover:scale-110" />
              </a>
            </div>

            {/* India Market Badge */}
            <div className="text-xs uppercase tracking-[0.2em] text-[#4a0807]/70 font-medium">
              🇮🇳 India • INR (₹)
            </div>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-2">
            <h4 className="footer-heading text-xs font-bold uppercase tracking-[0.3em] mb-10 text-[#4a0807]">{footerCms.collectionTitle || "Collection"}</h4>
            <ul className="space-y-5">
              {(footerCms.collectionLinks?.length ? footerCms.collectionLinks : [
                { label: "All Products", href: "/catalog" },
                { label: "The Craft", href: "/manufacturing" },
                { label: "Our Story", href: "/about" },
                { label: "Journal", href: "/blogs" },
                { label: "Bespoke Services", href: "/services" },
              ]).map((item) => (
                <li key={item.href + item.label}><Link href={item.href} className="footer-link">{item.label}</Link></li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div className="lg:col-span-2">
            <h4 className="footer-heading text-xs font-bold uppercase tracking-[0.3em] mb-10 text-[#4a0807]">{footerCms.conciergeTitle || "Concierge"}</h4>
            <ul className="space-y-5">
              {(footerCms.conciergeLinks?.length ? footerCms.conciergeLinks : [
                { label: "Contact Concierge", href: "/contact" },
                { label: "Book Consultation", href: "/appointment" },
                { label: "Shipping & Delivery", href: "/shipping-policy" },
                { label: "Returns & Exchanges", href: "/return-refund-policy" },
                { label: "Help Center", href: "/faqs" },
                { label: "Privacy Policy", href: "/privacy-policy" },
                { label: "Terms of Service", href: "/terms-conditions" },
              ]).map((item) => (
                <li key={item.href + item.label}><Link href={item.href} className="footer-link">{item.label}</Link></li>
              ))}
            </ul>
          </div>

          {/* Contact & Newsletter */}
          <div className="lg:col-span-4">
            <h4 className="footer-heading text-xs font-bold uppercase tracking-[0.3em] mb-10 text-[#4a0807]">Private Invitation</h4>
            <p className="footer-newsletter-text text-[#4a0807] font-light text-sm mb-8">
              Join our inner circle for exclusive previews of new collections and artisan stories.
            </p>
            
            <form onSubmit={handleSubscribe} className="newsletter-form mb-10">
              <div className="relative group">
                <input
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-transparent border-b border-[#4a0807]/30 py-4 pr-12 text-sm font-light focus:outline-none focus:border-[#4a0807] transition-all duration-500 text-[#4a0807] placeholder:text-[#4a0807]/40"
                />
                <button
                  type="submit"
                  className="absolute right-0 top-1/2 -translate-y-1/2 text-[#4a0807]/60 hover:text-[#4a0807] transition-colors"
                  aria-label="Subscribe"
                >
                  {isSubscribed ? "Sent" : <ArrowRight size={20} />}
                </button>
              </div>
            </form>

            <div className="space-y-5 text-sm font-light text-[#4a0807]">
              <div className="flex items-center gap-4 group">
                <MapPin size={18} className="text-[#4a0807]/70 shrink-0" />
                <p>{footerCms.address || "Safina Atelier & Heritage Center, Bhadohi & New Delhi, India"}</p>
              </div>
              <div className="flex items-center gap-4 group">
                <Phone size={18} className="text-[#4a0807]/70 shrink-0" />
                <a href={`tel:${(footerCms.phone || "+919953662052").replace(/\s+/g, "")}`} className="hover:underline">{footerCms.phone || "+91 99536 62052"}</a>
              </div>
              <div className="flex items-center gap-4 group">
                <Mail size={18} className="text-[#4a0807]/70 shrink-0" />
                <a href={`mailto:${footerCms.email || "safinacarpets@yahoo.com"}`} className="hover:underline">{footerCms.email || "safinacarpets@yahoo.com"}</a>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Section */}
        <div className="pt-12 border-t border-[#4a0807]/15 flex flex-col md:flex-row items-center justify-between gap-8">
          <p className="text-[#4a0807]/75 text-[10px] uppercase tracking-[0.4em] font-medium text-center md:text-left">
            © {new Date().getFullYear()} {footerCms.copyrightText || "SAFINA CARPETS. CRAFTED WITH PASSION."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
            <Link href="/shipping-policy" className="text-[#4a0807]/75 text-[10px] uppercase tracking-widest hover:text-[#4a0807] transition-colors">Shipping</Link>
            <Link href="/privacy-policy" className="text-[#4a0807]/75 text-[10px] uppercase tracking-widest hover:text-[#4a0807] transition-colors">Privacy</Link>
            <Link href="/terms-conditions" className="text-[#4a0807]/75 text-[10px] uppercase tracking-widest hover:text-[#4a0807] transition-colors">Terms</Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
