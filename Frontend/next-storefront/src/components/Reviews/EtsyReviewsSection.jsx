"use client";
import React, { useState } from "react";
import { Star, ShieldCheck, ExternalLink } from "lucide-react";

const VERIFIED_ETSY_REVIEWS = [
  {
    id: "rev-heather",
    author: "Heather",
    date: "11 Nov, 2026",
    rating: 5,
    item: "Hand Knotted Wool Area Rug – 3x5 ft, Mughal Medallion Design",
    text: "This rug is amazing, so beautiful and very well made. It arrived in perfect condition. Customer service was excellent from Shahid at Safina Carpet. I am so happy that I chose this rug.",
  },
  {
    id: "rev-laura",
    author: "Laura",
    date: "24 Aug, 2026",
    rating: 5,
    item: "Handmade Wool Oriental Rug 6x9 ft: Parda Tribal Design",
    text: "My rug arrived today. It's everything I hoped it would be. Wonderful craftsmanship, beautiful rich colors, lovely thick feel. Owner Shahid Beg communicated every step of the way and met all my expectations. Would recommend them highly.",
  },
  {
    id: "rev-athina",
    author: "Athina",
    date: "05 Jun, 2026",
    rating: 5,
    item: "Hand Knotted Mughal Wool Runner Rug 2.5x10 ft",
    text: "Excellent company to do business with, their customer service is superb and the prices are very fair. Mr. Beg tracked every step of the shipment and when it arrived, it was so well packaged to reach in perfect shape. Knowledgeable people who treat customers with the utmost respect and care!",
  },
  {
    id: "rev-james",
    author: "James",
    date: "29 May, 2026",
    rating: 5,
    item: "Hand Knotted Beige Tribal Wool Rug, 2x3 ft Geometric",
    text: "This rug exceeded expectations. It's beautiful, high quality, arrived on time and was extremely well packaged. I am extremely pleased and commend the merchant for a job very well done.",
  },
  {
    id: "rev-paul-custom",
    author: "Paul",
    date: "13 Jun, 2026",
    rating: 5,
    item: "Custom 5x8 ft Hand Knotted Rug – Deep Red",
    text: "I highly recommend this company if you want a custom made rug, or for that matter, any rug. The rug was made according to the planned schedule and delivered quickly. It was in the color I requested. Great job!",
  },
  {
    id: "rev-elrick",
    author: "Elrick",
    date: "04 Aug, 2026",
    rating: 5,
    item: "Hand Knotted Teal Wool Runner Rug 2.5x10 ft",
    text: "Great feel! Well packaged. Quick delivery from overseas.",
  },
  {
    id: "rev-etsy-oct15",
    author: "Verified Etsy Buyer",
    date: "15 Oct, 2026",
    rating: 5,
    item: "Hand Knotted Green Wool & Art Silk Floral Accent Rug 1x1 ft",
    text: "This is the second small size rug purchased, I love them! Super fast shipping and exactly as pictured. Great quality!",
  },
  {
    id: "rev-etsy-oct11",
    author: "Verified Etsy Buyer",
    date: "11 Oct, 2026",
    rating: 5,
    item: "Hand Knotted Blue Wool & Art Silk Medallion Accent Rug 1x1 ft",
    text: "Super fast shipping. The rug is so beautiful, very bright and colorful. I love the small size of the rug, thank you!",
  },
  {
    id: "rev-ola",
    author: "Ola",
    date: "22 Jul, 2026",
    rating: 5,
    item: "Hand Knotted Burgundy & Blue Wool Art Silk Rug 2x3 ft",
    text: "Good Support - Fast Shipping - Great Quality",
  },
  {
    id: "rev-paul-blue",
    author: "Paul",
    date: "22 Apr, 2026",
    rating: 5,
    item: "Hand Knotted Royal Blue Wool Area Rug 5x7 ft Mughal Garden",
    text: "Great service and shipping. The rug arrived very fast. I highly recommend them.",
  },
  {
    id: "rev-etsy-jan09",
    author: "Verified Etsy Buyer",
    date: "09 Jan, 2026",
    rating: 5,
    item: "6x9 Ivory Red Wool Rug: Hand-Knotted Tribal Geometric Carpet",
    text: "My new rug is so beautiful! I'm extremely happy with it and the quality is obvious. The seller was very nice and helpful, and even shared some videos of the rugs being made by hand. Already recommended this shop to a few of my friends.",
  },
  {
    id: "rev-regi",
    author: "Regi",
    date: "22 Sept, 2025",
    rating: 5,
    item: "9x12 Hand-Knotted Woollen Rug, Rich Red & Elegant Gold",
    text: "Great product and great service. Would recommend this brand.",
  },
];

export default function EtsyReviewsSection() {
  const [showAll, setShowAll] = useState(false);
  const visibleReviews = showAll ? VERIFIED_ETSY_REVIEWS : VERIFIED_ETSY_REVIEWS.slice(0, 6);

  return (
    <section className="mt-20 pt-16 border-t border-shibumi-black/10">
      <div className="flex flex-wrap items-end justify-between gap-6 mb-10">
        <div>
          <p className="font-body text-[10px] uppercase tracking-[0.28em] text-shibumi-maroon mb-1.5">
            Verified Etsy Reviews
          </p>
          <h2 className="font-display text-3xl text-shibumi-black">
            Trusted by Collectors Worldwide
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2.5 bg-white border border-shibumi-black/10 px-4 py-2.5">
            <div className="flex items-center gap-0.5 text-[#7A0C13]">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} size={13} fill="currentColor" strokeWidth={0} />
              ))}
            </div>
            <span className="font-body text-xs font-medium text-shibumi-black tabular-nums">
              5.0 / 5.0
            </span>
            <span className="text-[10px] font-body uppercase tracking-wider text-shibumi-dark-gray/60 border-l border-shibumi-black/10 pl-2.5">
              100% 5-Star Etsy Shop
            </span>
          </div>

          <a
            href="https://www.etsy.com/shop/SAFINACARPETSTRADER"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-body text-[10px] uppercase tracking-[0.2em] text-shibumi-maroon hover:underline"
          >
            Verify on Etsy
            <ExternalLink size={12} />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {visibleReviews.map((rev) => (
          <article
            key={rev.id}
            className="bg-white border border-shibumi-black/8 p-6 flex flex-col justify-between gap-4 hover:border-shibumi-maroon/25 transition-colors"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 text-[#7A0C13]">
                  {Array.from({ length: rev.rating }).map((_, idx) => (
                    <Star key={idx} size={12} fill="currentColor" strokeWidth={0} />
                  ))}
                </div>
                <span className="inline-flex items-center gap-1 text-[9px] font-body uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5">
                  <ShieldCheck size={10} />
                  Verified Etsy
                </span>
              </div>

              <p className="font-body text-xs sm:text-[13px] text-shibumi-dark-gray/85 leading-relaxed">
                &ldquo;{rev.text}&rdquo;
              </p>
            </div>

            <div className="pt-3 border-t border-shibumi-black/6 space-y-1">
              <p className="font-body text-[10px] text-shibumi-dark-gray/60 truncate" title={rev.item}>
                {rev.item}
              </p>
              <div className="flex items-center justify-between text-[11px] font-body">
                <span className="font-medium text-shibumi-black">{rev.author}</span>
                <span className="text-shibumi-dark-gray/50">{rev.date}</span>
              </div>
            </div>
          </article>
        ))}
      </div>

      {VERIFIED_ETSY_REVIEWS.length > 6 && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="px-7 py-3 border border-shibumi-black/25 bg-white text-shibumi-black font-body text-[10px] uppercase tracking-[0.2em] hover:border-shibumi-maroon hover:text-shibumi-maroon transition-colors cursor-pointer"
          >
            {showAll
              ? "Show Fewer Reviews"
              : `Read All ${VERIFIED_ETSY_REVIEWS.length} Verified Reviews`}
          </button>
        </div>
      )}
    </section>
  );
}
