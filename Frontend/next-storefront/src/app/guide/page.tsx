"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/dist/ScrollTrigger';
import { ArrowUpRight, ChevronRight, Info, ShieldCheck, Waves, Wind } from 'lucide-react';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const defaultRoomData = [
  {
    id: "living-room",
    title: "Living Room",
    subtitle: "Anchoring conversation and architectural flow",
    heroImage: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Classic Anchor",
        recommendedSize: "8×10 ft or 9×12 ft",
        tip: "Front legs of sofa & chairs rest 6–8 inches onto the rug; back legs stay off.",
        image: "/images/guide/living-classic.svg",
        description: "Ensure the front legs of your sofa and accent chairs rest comfortably on the rug. This bridges the seating group together while letting the surrounding hardwood or stone breathe."
      },
      {
        title: "The Island Layout",
        recommendedSize: "10×14 ft or 12×15 ft",
        tip: "All furniture legs sit completely on the rug with 18–24 inches of bare floor around.",
        image: "/images/guide/living-island.svg",
        description: "For expansive living rooms and open floor plans, an oversized rug unifies the entire seating arrangement—forming a singular, cohesive island of luxury."
      }
    ]
  },
  {
    id: "bedroom",
    title: "Bedroom",
    subtitle: "Soft warmth underfoot from first step to last",
    heroImage: "https://images.unsplash.com/photo-1560185007-cde436f6a4d0?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Grand Foundation",
        recommendedSize: "8×10 ft (Queen) · 9×12 ft (King)",
        tip: "Place two-thirds of the rug under the bed, stopping just ahead of the nightstands.",
        image: "/images/guide/bedroom-grand.svg",
        description: "Frame your sanctuary by placing the lower two-thirds of the rug perpendicular beneath the bed, leaving 24–30 inches of plush pile extending along both sides and the foot."
      },
      {
        title: "The Twin Runners",
        recommendedSize: "2.5×8 ft or 3×10 ft Pair",
        tip: "Align runners parallel to the bed, 3–4 inches clear of the bed frame.",
        image: "/images/guide/bedroom-runners.svg",
        description: "Matching hand-knotted runners flanking either side of the bed offer tailored symmetry and effortless maintenance, ideal for intimate suites or statement hardwood floors."
      }
    ]
  },
  {
    id: "dining-room",
    title: "Dining Room",
    subtitle: "Graceful proportion for effortless entertaining",
    heroImage: "/images/guide/dining-hero.jpg",
    layouts: [
      {
        title: "The Full Extension",
        recommendedSize: "9×12 ft or 10×14 ft",
        tip: "Allow 24–30 inches of extra rug beyond all four sides of the table for pulled-out chairs.",
        image: "/images/guide/dining-extension.svg",
        description: "Leave at least 24 inches of rug extending beyond every side of the dining table so chair legs glide smoothly without catching the edge when guests sit or stand."
      },
      {
        title: "The Round Sanctuary",
        recommendedSize: "8 ft or 10 ft Round",
        tip: "Add 48–60 inches to your round table's diameter to find your ideal round rug size.",
        image: "/images/guide/dining-round.svg",
        description: "Pair a circular or square dining table with a generously scaled round rug to echo the geometry of the room and soften architectural angles."
      }
    ]
  },
  {
    id: "kitchen",
    title: "Kitchen",
    subtitle: "Cushioned comfort and durability in high-traffic zones",
    heroImage: "https://images.unsplash.com/photo-1556911220-bff31c812dba?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Galley & Island Runner",
        recommendedSize: "2.5×8 ft or 3×10 ft Runner",
        tip: "Choose low-pile wool or flatweave; leave 3–4 inches clearance from cabinet toe-kicks.",
        image: "/images/guide/kitchen-runner.svg",
        description: "Place a durable, low-pile runner between your kitchen island and prep counter to cushion standing work zones while resisting stains and easy vacuuming."
      },
      {
        title: "The Breakfast Nook",
        recommendedSize: "5×7 ft or 6 ft Round",
        tip: "Flatweave or tight-knotted wool resists crumbs and lets café chairs slide easily.",
        image: "/images/guide/kitchen-nook.svg",
        description: "Define a sunlit breakfast corner or bistro table with a compact flatweave rug that adds warmth without obstructing nearby cabinetry or doors."
      }
    ]
  },
  {
    id: "hallway-entryway",
    title: "Hallway & Entryway",
    subtitle: "An unforgettable first impression and guided flow",
    heroImage: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Grand Welcome Runner",
        recommendedSize: "2.5×10 ft or 3×12 ft",
        tip: "Leave 4–6 inches of bare floor visible along both walls and 12–18 inches at each end.",
        image: "/images/guide/hallway-runner.svg",
        description: "Frame your corridor like a gallery walkway. Proper floor margins prevent the hallway from feeling narrow while protecting high-traffic flooring."
      },
      {
        title: "The Foyer Statement",
        recommendedSize: "5×7 ft or 6 ft Round",
        tip: "Ensure front door swing clears the rug pile height cleanly (choose flatweave or 0.3\" pile).",
        image: "/images/guide/hallway-foyer.svg",
        description: "In double-height foyers or square vestibules, a centered medallion or geometric rug establishes tonal harmony the moment the door opens."
      }
    ]
  },
  {
    id: "home-office",
    title: "Home Office & Study",
    subtitle: "Acoustic serenity and refined focus",
    heroImage: "https://images.unsplash.com/photo-1593062096033-9a26b09da705?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Executive Frame",
        recommendedSize: "6×9 ft or 8×10 ft",
        tip: "Extend the rug at least 30 inches behind the desk so your chair never rolls off the edge.",
        image: "/images/guide/office-executive.svg",
        description: "Center a tight-knotted wool or silk-blend rug beneath your desk and chair so seating moves smoothly while absorbing room echo."
      },
      {
        title: "The Reading Nook",
        recommendedSize: "4×6 ft or 5×7 ft",
        tip: "Angle or center beneath a lounge chair, ottoman, and floor lamp to create a quiet zone.",
        image: "/images/guide/office-nook.svg",
        description: "Define a quiet library corner or lounge armchair with an accent masterpiece that introduces warmth, texture, and visual grounding."
      }
    ]
  },
  {
    id: "staircase-landing",
    title: "Staircase & Landing",
    subtitle: "Architectural continuity across every level",
    heroImage: "https://images.unsplash.com/photo-1600573472591-ee6b68d14c68?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Tailored Stair Runner",
        recommendedSize: "26–32 in Wide Custom Runner",
        tip: "Leave 3–5 inches of wood or stone exposed on each side of the tread for a bespoke finish.",
        image: "/images/guide/staircase-runner.svg",
        description: "A continuous woven runner softens footsteps, reduces noise across floors, and adds slip-resistant traction on wooden or marble staircases."
      },
      {
        title: "The Upper Landing",
        recommendedSize: "4×6 ft or 5×8 ft",
        tip: "Center the rug between stairwells and bedroom doorways with 6 inches of border clearance.",
        image: "/images/guide/staircase-landing.svg",
        description: "Connect upstairs bedrooms with a serene landing rug that carries your home's color story seamlessly from the ground floor up."
      }
    ]
  },
  {
    id: "lounge-veranda",
    title: "Outdoor & Sunroom",
    subtitle: "Effortless elegance for sunlit gatherings",
    heroImage: "https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Covered Veranda",
        recommendedSize: "8×10 ft or 9×12 ft",
        tip: "Opt for breathable flatweave or natural jute/wool blends in shaded, covered patios.",
        image: "/images/guide/veranda-lounge.svg",
        description: "Ground outdoor lounge seating and low coffee tables with a textured flatweave that invites barefoot comfort and blurs the line between indoors and garden."
      },
      {
        title: "The Sunlit Conservatory",
        recommendedSize: "6×9 ft or 8×10 ft",
        tip: "Rotate every 6 months in bright sunrooms to ensure even, graceful natural patina.",
        image: "/images/guide/veranda-conservatory.svg",
        description: "In glass-walled conservatories and sunrooms, botanical-dyed rugs anchor rattan, linen, and stone with enduring warmth."
      }
    ]
  }
];

const GuideHero = () => {
  const containerRef = useRef(null);
  const textRef = useRef(null);
  const bgRef = useRef(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(textRef.current.children, 
        { y: 80, opacity: 0 },
        { y: 0, opacity: 1, duration: 1.5, stagger: 0.2, ease: 'power4.out', delay: 0.5 }
      );

      gsap.to(bgRef.current, {
        y: '20%',
        ease: 'none',
        scrollTrigger: {
          trigger: containerRef.current,
          start: 'top top',
          end: 'bottom top',
          scrub: true
        }
      });
    }, containerRef);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={containerRef} className="relative h-[74svh] min-h-[500px] max-h-[820px] w-full flex items-center justify-center overflow-hidden bg-shibumi-black">
      <div ref={bgRef} className="absolute inset-0 w-full h-[120%] -top-[10%] opacity-60">
        <img 
          src="/images/about-showroom.jpg"
          className="w-full h-full object-cover"
          alt="Luxury Rug Background"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75" />
      </div>

      <div ref={textRef} className="relative z-10 text-center px-6 max-w-4xl">
        <span className="font-body text-white/70 text-[10px] md:text-xs uppercase tracking-[0.5em] md:tracking-[0.8em] block mb-6">The Safina Perspective</span>
        <h1 className="font-display text-white text-5xl sm:text-7xl md:text-[7.5rem] leading-[0.9] tracking-tight mb-8">
          Mastering the <br /> <span className="italic font-light">Space</span>
        </h1>
        <div className="flex flex-col items-center gap-6">
          <div className="w-px h-14 md:h-20 bg-gradient-to-b from-white/50 to-transparent" />
          <p className="font-body text-white/80 text-sm md:text-lg max-w-xl mx-auto leading-relaxed tracking-wide">
            An editorial guide to choosing, placing, and preserving your handcrafted masterpieces.
          </p>
        </div>
      </div>
    </section>
  );
};

const RoomSection = ({ room, index }) => {
  const sectionRef = useRef(null);
  const titleRef = useRef(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(titleRef.current, 
        { y: 24, opacity: 0 },
        { 
          y: 0, 
          opacity: 1, 
          duration: 1.0, 
          ease: 'power3.out',
          scrollTrigger: {
            trigger: sectionRef.current,
            start: 'top 78%',
          }
        }
      );
    }, sectionRef);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={sectionRef} id={room.id} className="py-16 md:py-24 bg-white overflow-hidden border-b border-shibumi-black/5 last:border-none data-section scroll-mt-32">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 md:mb-12 gap-6">
          <div ref={titleRef} className="max-w-2xl">
            <span className="text-shibumi-maroon font-body text-[10px] uppercase tracking-[0.5em] block mb-3">
              Perspective {String(index + 1).padStart(2, "0")}
            </span>
            <h2 className="font-display text-4xl sm:text-5xl md:text-7xl text-shibumi-black leading-none uppercase">
              The {room.title} <br /> <span className="italic font-light text-2xl sm:text-3xl md:text-5xl">Perspective</span>
            </h2>
            {room.subtitle && (
              <p className="font-body text-shibumi-dark-gray/60 text-sm sm:text-base mt-4 font-light">
                {room.subtitle}
              </p>
            )}
          </div>
          <div className="hidden md:block">
            <div className="w-24 h-px bg-shibumi-black/15" />
          </div>
        </div>

        {room.heroImage && (
          <div className="relative w-full aspect-[21/8] min-h-[200px] rounded-2xl overflow-hidden mb-12 border border-black/[0.06] shadow-sm group">
            <img
              src={room.heroImage}
              alt={`${room.title} inspiration`}
              className="w-full h-full object-cover transition-transform duration-[1.8s] ease-out group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 flex items-end justify-between text-white">
              <span className="font-body text-[10px] uppercase tracking-[0.35em] text-white/80">
                Architectural Placement Study
              </span>
              <span className="font-display italic text-xl sm:text-2xl text-white/95">
                {room.title}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-14">
          {room.layouts.map((layout, i) => (
            <motion.div 
              key={i}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8, delay: i * 0.15 }}
              className="space-y-5 group min-w-0"
            >
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#f8f6f2] border border-black/[0.06] shadow-sm flex items-center justify-center p-3 sm:p-5">
                <img 
                  src={layout.image} 
                  alt={layout.title}
                  className="w-full h-full object-contain transition-transform duration-700 group-hover:scale-[1.02]"
                />
              </div>
              <div className="space-y-3 px-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-2xl sm:text-3xl text-shibumi-black">{layout.title}</h3>
                  {layout.recommendedSize && (
                    <span className="px-3 py-1 rounded-full bg-shibumi-maroon/8 border border-shibumi-maroon/15 text-shibumi-maroon font-body text-[10px] uppercase tracking-[0.16em]">
                      {layout.recommendedSize}
                    </span>
                  )}
                </div>
                <p className="font-body text-shibumi-dark-gray/75 text-sm sm:text-base leading-relaxed font-light">
                  {layout.description}
                </p>
                {layout.tip && (
                  <div className="pt-2 border-t border-black/[0.06] flex items-start gap-2.5 text-xs sm:text-sm text-shibumi-black/80 font-body">
                    <span className="text-shibumi-maroon font-semibold uppercase tracking-[0.14em] text-[10px] mt-0.5 shrink-0">
                      Rule of Thumb:
                    </span>
                    <span className="font-light leading-relaxed">{layout.tip}</span>
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default function GuidePage() {
  const [activeSection, setActiveSection] = useState("living-room");
  const [roomData, setRoomData] = useState(defaultRoomData);

  useEffect(() => {
    const medusaUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000";
    fetch(`${medusaUrl}/store/guides`, {
      headers: { "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || "" },
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.chapters) && data.chapters.length > 0) {
          setRoomData(
            data.chapters.map((ch: {
              slug?: string;
              id: string;
              title: string;
              hero_image?: string;
              layouts?: typeof defaultRoomData[number]["layouts"];
            }) => ({
              id: ch.slug || ch.id,
              title: ch.title,
              heroImage: ch.hero_image || "",
              layouts: ch.layouts || [],
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const observerOptions = {
      root: null,
      rootMargin: '-20% 0px -70% 0px',
      threshold: 0
    };

    const observerCallback = (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActiveSection(entry.target.id);
        }
      });
    };

    const observer = new IntersectionObserver(observerCallback, observerOptions);
    const sections = document.querySelectorAll('.data-section, #care');
    sections.forEach((section) => observer.observe(section));

    return () => observer.disconnect();
  }, []);

  const scrollToSection = (e, id) => {
    e.preventDefault();
    const element = document.getElementById(id);
    if (element) {
      const offset = 122; // 64px sticky navbar + 52px subnav + 6px breathing space
      const elementPosition = element.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - offset;

      window.scrollTo({
        top: offsetPosition,
        behavior: "smooth"
      });
    }
  };

  return (
    <div className="bg-white min-h-screen">
      <GuideHero />

      {/* Sticky Sub-Navigation — Flush beneath sticky 64px navbar */}
      <div className="sticky top-16 z-30 bg-white border-y border-black/[0.08] shadow-xs">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-8 md:gap-12 overflow-x-auto no-scrollbar">
            <span className="font-body text-[10px] uppercase tracking-widest text-shibumi-black/40 whitespace-nowrap">Explore Rooms</span>
            <div className="flex gap-6 md:gap-8">
              {roomData.map((room) => (
                <a 
                  key={room.id}
                  href={`#${room.id}`}
                  onClick={(e) => scrollToSection(e, room.id)}
                  className={`font-body text-[10px] uppercase tracking-widest transition-colors relative group whitespace-nowrap ${activeSection === room.id ? 'text-shibumi-maroon' : 'text-shibumi-black'}`}
                >
                  {room.title}
                  <span className={`absolute -bottom-1 left-0 h-px bg-shibumi-maroon transition-all ${activeSection === room.id ? 'w-full' : 'w-0 group-hover:w-full'}`} />
                </a>
              ))}
              <a 
                href="#care" 
                onClick={(e) => scrollToSection(e, 'care')}
                className={`font-body text-[10px] uppercase tracking-widest transition-colors relative group whitespace-nowrap ${activeSection === 'care' ? 'text-shibumi-maroon' : 'text-shibumi-black'}`}
              >
                Care & Storage
                <span className={`absolute -bottom-1 left-0 h-px bg-shibumi-maroon transition-all ${activeSection === 'care' ? 'w-full' : 'w-0 group-hover:w-full'}`} />
              </a>
            </div>
          </div>
          <div className="hidden lg:block">
            <Link
              href="/appointment"
              className="flex items-center gap-3 font-body text-[10px] uppercase tracking-widest text-shibumi-black/70 hover:text-shibumi-black transition-colors"
            >
              <Info size={14} /> Design Consultation
            </Link>
          </div>
        </div>
      </div>

      {/* Room Sections */}
      {roomData.map((room, index) => (
        <RoomSection key={room.id} room={room} index={index} />
      ))}

      {/* Care & Instruction Section */}
      <section id="care" className="relative py-20 md:py-32 bg-shibumi-black text-white overflow-hidden">
        {/* Decorative Watermark */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-[0.03]">
          <h2 className="font-display text-[30vw] italic whitespace-nowrap">Preservation</h2>
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 lg:grid-cols-[5fr_7fr] gap-10 lg:gap-16 items-center">
            <div className="space-y-8 min-w-0">
              <div className="space-y-5">
                <span className="text-shibumi-maroon text-[10px] tracking-[0.5em] font-body uppercase block">Safekeeping</span>
                <h2 className="font-display text-5xl sm:text-6xl md:text-7xl leading-none">The Art of <br /> <span className="italic font-light">Endurance</span></h2>
              </div>
              <p className="font-body text-white/65 text-base sm:text-lg leading-relaxed font-light">
                A handcrafted rug is a living legacy. Proper care ensures its story continues for generations.
              </p>
              <div className="space-y-6 pt-6 border-t border-white/10">
                <div className="flex items-start gap-5 group">
                  <div className="w-12 h-12 shrink-0 rounded-full border border-white/20 flex items-center justify-center group-hover:bg-white group-hover:text-shibumi-black transition-all">
                    <ShieldCheck size={20} />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <h4 className="font-display text-xl">Storage Mastery</h4>
                    <p className="text-white/55 text-sm font-light leading-relaxed">Ensure rugs are cleaned, dried, and rolled in a cool, dark, climate-controlled space.</p>
                  </div>
                </div>
                <div className="flex items-start gap-5 group">
                  <div className="w-12 h-12 shrink-0 rounded-full border border-white/20 flex items-center justify-center group-hover:bg-white group-hover:text-shibumi-black transition-all">
                    <Waves size={20} />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <h4 className="font-display text-xl">Spill Response</h4>
                    <p className="text-white/55 text-sm font-light leading-relaxed">Blot immediately with a clean, white cloth. Never rub, as it can damage the delicate fibers.</p>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="min-w-0">
              <div className="relative rounded-2xl overflow-hidden aspect-[4/5] sm:aspect-[5/4] lg:aspect-[4/5] group">
                <img 
                  src="/images/blog-care.jpg" 
                  alt="Rug Maintenance"
                  className="w-full h-full object-cover transition-transform duration-[3s] group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-shibumi-black via-black/30 to-transparent opacity-80" />
                <div className="absolute bottom-4 left-4 right-4 sm:bottom-8 sm:left-8 sm:right-8">
                  <div className="p-5 sm:p-8 bg-black/55 backdrop-blur-xl border border-white/20 rounded-xl space-y-4">
                    <div className="flex items-center gap-3 text-white">
                      <Wind size={22} className="text-shibumi-pink shrink-0" />
                      <h3 className="font-display text-2xl">Professional Cleaning</h3>
                    </div>
                    <p className="text-white/80 font-body text-sm sm:text-base font-light leading-relaxed">
                      We recommend professional cleaning every 3-5 years to remove deep-seated dust and restore the natural oils in the wool.
                    </p>
                    <Link
                      href="/contact"
                      className="block text-center w-full py-3.5 sm:py-4 bg-white text-shibumi-black rounded-full font-body text-[10px] uppercase tracking-[0.25em] hover:bg-shibumi-maroon hover:text-white transition-all"
                    >
                      Schedule Expert Service
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer CTA */}
      <section className="py-20 md:py-32 text-center bg-white">
        <div className="max-w-3xl mx-auto space-y-8 md:space-y-10 px-6">
          <h2 className="font-display text-4xl sm:text-6xl md:text-7xl text-shibumi-black leading-tight italic">
            Your space, <br /> reimagined.
          </h2>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 md:gap-6">
            <Link href="/catalog" className="w-full sm:w-auto px-12 py-4 sm:py-5 bg-shibumi-black text-white rounded-full font-body text-[10px] uppercase tracking-[0.25em] hover:bg-shibumi-maroon transition-all">
              Explore Collections
            </Link>
            <Link href="/services" className="w-full sm:w-auto px-12 py-4 sm:py-5 border border-shibumi-black/15 rounded-full font-body text-[10px] uppercase tracking-[0.25em] hover:bg-shibumi-black hover:text-white transition-all">
              Bespoke Design
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
