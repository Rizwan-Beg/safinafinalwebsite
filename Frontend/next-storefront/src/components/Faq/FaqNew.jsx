"use client";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Minus } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/dist/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const FaqItem = ({ question, answer, isOpen, onClick, index }) => {
  return (
    <div className="border-b border-shibumi-maroon/10 last:border-none py-8 group">
      <button
        type="button"
        onClick={onClick}
        aria-expanded={isOpen}
        className="flex justify-between items-center w-full text-left gap-8 cursor-pointer bg-transparent border-0 p-0"
      >
        <div className="flex items-start gap-6">
          <span className="font-display text-shibumi-maroon/40 text-lg pt-1">
            0{index + 1}
          </span>
          <h3
            className={`text-xl md:text-2xl font-display transition-smooth ${
              isOpen
                ? "text-shibumi-maroon"
                : "text-shibumi-dark-gray group-hover:text-shibumi-maroon"
            }`}
          >
            {question}
          </h3>
        </div>
        <span
          className={`shrink-0 w-10 h-10 rounded-full border border-shibumi-maroon/25 flex items-center justify-center transition-all duration-500 ${
            isOpen
              ? "bg-shibumi-maroon border-shibumi-maroon rotate-180"
              : "group-hover:border-shibumi-maroon"
          }`}
        >
          {isOpen ? (
            <Minus size={18} className="text-white" />
          ) : (
            <Plus size={18} className="text-shibumi-maroon" />
          )}
        </span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-5 pl-6 sm:pl-14 pr-2 sm:pr-12">
              <p className="font-body text-shibumi-dark-gray/80 text-base sm:text-lg leading-relaxed max-w-4xl">
                {answer}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const FaqNew = () => {
  const [openIndex, setOpenIndex] = useState(0);
  const containerRef = useRef(null);
  const titleRef = useRef(null);
  const [faqData, setFaqData] = useState([
    {
      question: "What materials are your rugs made from?",
      answer:
        "Our rugs are crafted from 100% natural wool, luxurious silk, bamboo silk blends, and durable organic cotton/jute. Each product page lists its exact fibre composition, weave technique, and care notes.",
    },
    {
      question: "How do I clean and care for my rug?",
      answer:
        "For routine maintenance, vacuum gently without a beater bar and rotate every 6 months for even wear. Blot spills immediately with a clean, dry cloth and avoid harsh detergents. For deep cleaning, we recommend specialist hand-knotted rug care.",
    },
    {
      question: "What is your shipping policy?",
      answer:
        "We offer complimentary insured shipping across India on qualifying catalog orders. Once placed, orders are dispatched within 2–3 business days with live tracking details emailed to you.",
    },
    {
      question: "What is your return & exchange policy?",
      answer:
        "Non-custom catalog rugs in original, unused condition are eligible for a return or exchange request within 14 days of delivery. Custom-sized or Rug Studio bespoke pieces are crafted to order and are final sale.",
    },
    {
      question: "Can I order a custom-sized or custom-coloured rug?",
      answer:
        "Yes! Launch our interactive Rug Studio (/rug-studio) to adjust dimensions and wool yarn colours, or book a private video consultation via /appointment to collaborate directly with our design consultants.",
    },
  ]);

  useEffect(() => {
    const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
    fetch(`${medusaUrl}/store/faqs`, {
      headers: { "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "" },
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.faqs) && data.faqs.length > 0) {
          setFaqData(data.faqs);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !titleRef.current) return;

    gsap.fromTo(
      titleRef.current.children,
      { opacity: 0, y: 50 },
      {
        opacity: 1,
        y: 0,
        duration: 1.0,
        stagger: 0.15,
        ease: "power4.out",
        scrollTrigger: {
          trigger: titleRef.current,
          start: "top 85%",
        },
      }
    );
  }, []);

  return (
    <div className="bg-shibumi-white min-h-screen pt-12 sm:pt-16 pb-24 overflow-hidden">
      <div className="max-w-7xl mx-auto px-6 md:px-12">
        <div ref={titleRef} className="mb-24 text-center">
          <span className="font-body text-shibumi-maroon text-sm uppercase tracking-[0.4em] block mb-6">
            Support Concierge
          </span>
          <h1 className="font-display text-5xl md:text-7xl text-shibumi-maroon tracking-tight leading-none mb-8">
            Curated Knowledge
          </h1>
          <div className="w-24 h-px bg-shibumi-maroon mx-auto opacity-30" />
        </div>

        <div ref={containerRef} className="max-w-4xl mx-auto">
          {faqData.map((item, index) => (
            <FaqItem
              key={index}
              index={index}
              question={item.question}
              answer={item.answer}
              isOpen={openIndex === index}
              onClick={() => setOpenIndex(openIndex === index ? null : index)}
            />
          ))}
        </div>

        <div className="mt-32 text-center">
          <div className="bg-[#FFE5E6]/50 p-12 md:p-20 rounded-[3rem] border border-shibumi-maroon/5 relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-64 h-64 bg-shibumi-maroon/5 rounded-full -mr-32 -mt-32 transition-smooth group-hover:scale-110" />
            <h2 className="font-display text-3xl md:text-5xl text-shibumi-maroon mb-8 relative z-10">
              Still Have Questions?
            </h2>
            <p className="font-body text-shibumi-dark-gray/80 text-lg mb-10 max-w-2xl mx-auto relative z-10">
              Our design consultants are available for personalized guidance on choosing the perfect piece for your sanctuary.
            </p>
            <div className="flex flex-col md:flex-row items-center justify-center gap-6 relative z-10">
              <Link
                href="/contact"
                className="px-10 py-5 bg-shibumi-maroon text-white rounded-full font-body text-sm uppercase tracking-widest transition-smooth hover:bg-shibumi-maroon/90 hover:-translate-y-1 hover:shadow-xl"
              >
                Contact Concierge
              </Link>
              <Link
                href="/appointment"
                className="px-10 py-5 border border-shibumi-maroon text-shibumi-maroon rounded-full font-body text-sm uppercase tracking-widest transition-smooth hover:bg-shibumi-maroon hover:text-white hover:-translate-y-1"
              >
                Book Appointment
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FaqNew;
