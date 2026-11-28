export const DEFAULT_HOMEPAGE_SECTIONS = [
  { id: "hero", label: "Hero Slider", enabled: true },
  { id: "meetManuf", label: "Meet Manufacturers", enabled: true },
  { id: "subHero", label: "Philosophy & Stats", enabled: true },
  { id: "videoSection", label: "The Craft Banner", enabled: true },
  { id: "masterpieces", label: "Masterpieces Collection", enabled: true },
  { id: "rugVisual", label: "AI Rug Visualizer Showcase", enabled: true },
  { id: "features", label: "Value Propositions", enabled: true },
  { id: "blog", label: "Journal / Editorial", enabled: true },
  { id: "shopColor", label: "Shop by Color", enabled: true },
  { id: "shopSize", label: "Shop by Size", enabled: true },
  { id: "shopMaterial", label: "Shop by Material", enabled: true },
  { id: "story", label: "Discover Our Story (Tabs)", enabled: true },
  { id: "beginJourney", label: "Heritage & Begin Journey", enabled: true },
]

export const DEFAULT_CMS_DATA: Record<string, Record<string, any>> = {
  homepage: {
    sections: {
      order: DEFAULT_HOMEPAGE_SECTIONS,
    },
    meetManuf: {
      eyebrow: "Direct Connection",
      heading: "Meet Manufacturers Directly",
      cards: [
        {
          title: "Heirloom Craftsmanship",
          description: "We are proud to champion artisanal techniques passed down through generations.",
          link: "Craftsmanship",
          href: "/manufacturing",
        },
        {
          title: "Direct Sourcing",
          description: "By working directly with master weavers, we ensure fair value for both creators and collectors.",
          link: "Our Heritage",
          href: "/about",
        },
        {
          title: "Authentic Quality",
          description: "Each piece is hand-selected and comes with a guarantee of origin and premium materials.",
          link: "Learn More",
          href: "/guide",
        },
        {
          title: "A Truly Personal Service",
          description: "Our experts are here to help you find the perfect masterpiece for your unique space.",
          link: "Our Services",
          href: "/services",
        },
      ],
    },
    subHero: {
      eyebrow: "Our Philosophy",
      heading: "Where Art Meets Tradition",
      paragraphs: [
        "For over four decades, Safina Carpets has been dedicated to preserving the ancient art of Mughal-era carpet weaving. Each rug in our collection tells a story of heritage, craftsmanship, and uncompromising quality.",
        "We work directly with master weavers, ensuring every piece is hand-knotted using time-honored techniques passed down through generations. Our commitment to authenticity ensures a masterpiece for every home.",
      ],
      ctaText: "Discover Our Heritage",
      ctaHref: "/about",
      image: "/images/subhero-1.jpg",
      stats: [
        { value: 2500, suffix: "+", label: "Years of Tradition" },
        { value: 40, suffix: "+", label: "Years in Business" },
        { value: 5000, suffix: "+", label: "Rugs Curated" },
        { value: 100, suffix: "%", label: "Hand-Knotted" },
      ],
    },
    videoSection: {
      eyebrow: "The Craft",
      heading: "Every Knot Tells a Story of Heritage",
      description:
        "The art of carpet weaving is a labor of love that can take months or even years to complete. Master weavers tie each knot by hand, creating intricate patterns that have remained unchanged for millennia.",
      ctaText: "Watch the Process",
      ctaHref: "/manufacturing",
      backgroundImage: "/images/video-section-bg.jpg",
    },
    masterpieces: {
      tag: "Our Collection",
      heading: "Masterpieces for Your Home",
      description:
        "Explore our curated selection of authentic Persian and Oriental rugs. From the geometric boldness of Heriz to the floral elegance of Kashan, each piece represents the pinnacle of weaving artistry.",
      viewAllText: "View All Rugs",
      categories: ["All", "Traditional", "Tribal", "Silk", "Modern"],
    },
    rugVisual: {
      eyebrow: "Digital Experience",
      heading: "AI Rug Visualizer",
      description:
        "Upload a photo of your room or explore our curated interiors to see how any Safina masterpiece transforms your space in real time.",
      primaryBtnText: "Try Room Visualizer",
      primaryBtnHref: "/visualizer",
      secondaryBtnText: "Design Custom Rug",
      secondaryBtnHref: "/rug-studio",
    },
    features: {
      items: [
        {
          icon: "Truck",
          title: "Global Shipping",
          description: "White-glove delivery service to over 50 countries worldwide.",
        },
        {
          icon: "ShieldCheck",
          title: "Authenticity Guaranteed",
          description: "Each piece comes with a certified certificate of origin and age.",
        },
        {
          icon: "Leaf",
          title: "Natural Dyes",
          description: "We use only organic pigments derived from plants and minerals.",
        },
        {
          icon: "Heart",
          title: "Ethical Sourcing",
          description: "Supporting weaving communities and ensuring fair trade practices.",
        },
      ],
    },
    shopSize: {
      eyebrow: "The Perfect Fit",
      heading: "Shop by Size",
      description: "From intimate accents to grand gallery statements, find the exact proportions for your room.",
      sizes: ["3x5", "4x6", "5x7", "6x9", "7x10", "8x10", "9x12", "10x14", "11x15", "12x18", "14x20", "16x24"],
    },
    shopMaterial: {
      eyebrow: "Pure Fibres",
      heading: "Shop by Material",
      materials: [
        {
          name: "Wool",
          image: "/handmade.png",
          description: "Authentic hand-knotted New Zealand and mountain wool, spun for decades of durability.",
        },
        {
          name: "Silk",
          image: "/staple.png",
          description: "Lustrous botanical and mulberry silk carpets with remarkable patina and detail.",
        },
        {
          name: "Wool & Silk",
          image: "/machinemade.png",
          description: "Harmonious wool foundations highlighted by silk motifs that catch natural light.",
        },
      ],
    },
    story: {
      eyebrow: "The Safina Legacy",
      heading: "Discover Our Story",
      tabs: [
        {
          key: "STORIES",
          title: "Our Journey",
          content:
            "Founded in 1970, Safina Carpets began with a vision to bring the timeless elegance of Mughal artistry to the modern world. Every knot we tie is a testament to our commitment to excellence and our respect for heritage.",
          image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80",
          alt: "Artisans sharing stories",
          href: "/blogs",
        },
        {
          key: "GUIDE",
          title: "Expert Guidance",
          content:
            "Choosing the right rug is an art form. Our experts provide personalized consultations to help you select the perfect piece that complements your architecture, lighting, and lifestyle.",
          image: "https://images.unsplash.com/photo-1554995207-c18c203602cb?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80",
          alt: "Interior design consultation",
          href: "/guide",
        },
        {
          key: "VISION",
          title: "A Vision for Spaces",
          content:
            "We believe a rug is the soul of a room. Our vision is to create environments that inspire tranquility and evoke a sense of luxurious comfort through thoughtful, hand-crafted design.",
          image: "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80",
          alt: "Luxurious living space",
          href: "/about",
        },
        {
          key: "HERITAGE",
          title: "Living Heritage",
          content:
            "Our weavers use techniques passed down through generations. By supporting these traditional crafts, we ensure that the ancient art of hand-knotting continues to thrive in the 21st century.",
          image: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80",
          alt: "Traditional loom work",
          href: "/manufacturing",
        },
        {
          key: "SERVICES",
          title: "Bespoke Services",
          content:
            "From custom sizing and color matching to professional cleaning and restoration, we offer a full suite of services to ensure your heirloom rug lasts for generations to come.",
          image: "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80",
          alt: "Professional service",
          href: "/services",
        },
      ],
    },
    beginJourney: {
      aboutSections: [
        {
          tag: "Heritage",
          heading: "A Legacy Woven in Time",
          paragraphs: [
            "The story of Safina Carpets began over four generations ago, preserving centuries of artisanal Mughal techniques passed down with reverence and passion.",
            "From the master weaving workshops to global sanctuaries of design, we champion master artisans who maintain hand-knotting traditions unchanged for millennia. Today, we continue this sacred mission of preservation and celebration.",
          ],
          quote: "",
          attribution: "",
          image: "/images/about-heritage.jpg",
          backgroundColor: "#2c2420",
          textColor: "#ffffff",
        },
        {
          tag: "Philosophy",
          heading: "Quality Without Compromise",
          paragraphs: [],
          quote:
            "A genuine hand-knotted rug is not merely a floor covering—it is a testament to human patience, artistry, and the enduring beauty of tradition.",
          attribution: "— Sayeed Beg, Founder",
          image: "/images/about-showroom.jpg",
          backgroundColor: "#f7f3ef",
          textColor: "#2c2420",
        },
      ],
      contact: {
        heading: "Begin Your Journey",
        description:
          "Whether you're seeking a specific piece, need design consultation, or simply wish to learn more about our collection, we invite you to connect with us.",
        locationLabel: "Showroom",
        location: "Safina Atelier & Heritage Center, Bhadohi & New Delhi, India",
        emailLabel: "Email",
        email: "safinacarpets@yahoo.com",
        phoneLabel: "Phone",
        phone: "+91 99536 62052",
        backgroundImage: "/images/contact-bg.jpg",
      },
    },
  },
  navigation: {
    header: {
      consultationLabel: "PRIVATE RUG CONSULTATION",
      homeLinks: [
        { label: "ABOUT US", href: "/about", type: "link" },
        { label: "SHOP", href: "/catalog", type: "dropdown", dropdownKey: "shop" },
        { label: "RUG STUDIO", href: "/rug-studio", type: "link" },
        { label: "SERVICES", href: "/services", type: "link" },
        { label: "GUIDE", href: "/guide", type: "link" },
        { label: "MANUFACTURING", href: "/manufacturing", type: "link" },
        { label: "POLICIES", href: "/privacy-policy", type: "dropdown", dropdownKey: "policies" },
        { label: "CONTACT", href: "/contact", type: "link" },
        { label: "BLOGS", href: "/blogs", type: "link" },
        { label: "FAQS", href: "/faqs", type: "link" },
      ],
      innerLinks: [
        { label: "Shop", href: "/catalog", type: "dropdown", dropdownKey: "shop" },
        { label: "Rug Studio", href: "/rug-studio", type: "link" },
        { label: "Craftsmanship", href: "/manufacturing", type: "link" },
        { label: "Services", href: "/services", type: "link" },
        { label: "About", href: "/about", type: "link" },
      ],
    },
    footer: {
      brandName: "SAFINA CARPETS",
      description:
        "Crafting timeless elegance since generations. We preserve the heritage of Mughal-era artistry through premium handwoven rugs that tell a story of luxury and tradition.",
      socialLinks: {
        instagram: "https://instagram.com/safinacarpets",
        facebook: "https://facebook.com/safinacarpets",
        twitter: "https://x.com/safinacarpets",
      },
      collectionTitle: "Collection",
      collectionLinks: [
        { label: "All Products", href: "/catalog" },
        { label: "The Craft", href: "/manufacturing" },
        { label: "Our Story", href: "/about" },
        { label: "Journal", href: "/blogs" },
        { label: "Bespoke Services", href: "/services" },
      ],
      conciergeTitle: "Concierge",
      conciergeLinks: [
        { label: "Contact Concierge", href: "/contact" },
        { label: "Book Consultation", href: "/appointment" },
        { label: "Shipping & Delivery", href: "/shipping-policy" },
        { label: "Returns & Exchanges", href: "/return-refund-policy" },
        { label: "Help Center", href: "/faqs" },
        { label: "Privacy Policy", href: "/privacy-policy" },
        { label: "Terms of Service", href: "/terms-conditions" },
      ],
      newsletterTitle: "Private Invitation",
      newsletterText: "Join our inner circle for exclusive previews of new collections and artisan stories.",
      address: "Safina Atelier & Heritage Center, Bhadohi & New Delhi, India",
      phone: "+91 99536 62052",
      email: "safinacarpets@yahoo.com",
      copyrightText: "SAFINA CARPETS. CRAFTED WITH PASSION.",
    },
    seo: {
      siteTitle: "Safina Carpets | Luxury Handmade Heritage Rugs",
      metaDescription:
        "Safina Carpets offers an exquisite collection of luxury hand-knotted rugs, crafted by generational artisans. Discover Persian, Oriental, and modern masterpieces.",
      keywords: "luxury carpets, handmade rugs, Persian rugs, Oriental rugs, Safina Carpets, hand-knotted, custom rugs",
    },
  },
  page: {
    about: {
      eyebrow: "Since 1970 — The Art of Handweaving",
      heroTitle: "Safina Carpets",
      heroImage: "https://c.animaapp.com/gH0bez6V/img/rectangle-25.svg",
      legacyEyebrow: "The Legacy",
      legacyHeading: "A Story Spanning Four Generations",
      legacyParagraphs: [
        "Established in 1970, Safina Carpets has its roots in the Mughal era, where carpets adorned royal courts and symbolised luxury and refinement.",
        "Founded by my grandfather, Sayeed Beg, who handcrafted intricate carpets, the tradition grew through the efforts of my father, Shahid Beg.",
      ],
      legacyQuote: "We believe a carpet is the soul of a room.",
      legacyImage: "https://c.animaapp.com/gH0bez6V/img/rectangle-29.svg",
    },
    contact: {
      eyebrow: "Concierge",
      heading: "Connect with Our Atelier",
      description:
        "Whether you are commissioning a bespoke heirloom, seeking sizing guidance, or collaborating on an architectural project, our specialists are at your service.",
      showroomAddress: "Safina Atelier & Heritage Center, Bhadohi & New Delhi, India",
      phone: "+91 99536 62052",
      email: "safinacarpets@yahoo.com",
      hours: "Mon – Sat: 10:00 AM – 7:00 PM IST",
      topics: [
        "Bespoke Rug Commission",
        "Catalog & Sizing Advice",
        "Trade & Architect Collaboration",
        "Order & Shipping Support",
        "Cleaning & Restoration",
      ],
    },
    services: {
      eyebrow: "Bespoke Concierge",
      heading: "Curated Services",
      description: "Comprehensive care, custom design commissions, and trade partnerships tailored to discerning collectors.",
    },
    manufacturing: {
      eyebrow: "Living Heritage",
      heading: "The Craft of Hand-Knotting",
      description: "Every Safina carpet passes through dozens of master hands—from raw wool carding and botanical dyeing to hand-knotting and finishing.",
    },
    "privacy-policy": {
      title: "Privacy Policy",
      lastUpdated: "January 2025",
      body: "",
    },
    "shipping-policy": {
      title: "Shipping Policy",
      lastUpdated: "January 2025",
      body: "",
    },
    "return-refund-policy": {
      title: "Return & Refund Policy",
      lastUpdated: "November 2025",
      body: "",
    },
    "terms-conditions": {
      title: "Terms & Conditions",
      lastUpdated: "January 2025",
      body: "",
    },
  },
}

export const DEFAULT_FAQS = [
  {
    question: "What materials are your rugs made from?",
    answer:
      "Our rugs are crafted from 100% natural wool, luxurious silk, bamboo silk blends, and durable organic cotton/jute. Each product page lists its exact fibre composition, weave technique, and care notes.",
    category: "Materials",
    sort_order: 0,
    is_active: true,
  },
  {
    question: "How do I clean and care for my rug?",
    answer:
      "For routine maintenance, vacuum gently without a beater bar and rotate every 6 months for even wear. Blot spills immediately with a clean, dry cloth and avoid harsh detergents. For deep cleaning, we recommend specialist hand-knotted rug care.",
    category: "Care",
    sort_order: 1,
    is_active: true,
  },
  {
    question: "What is your shipping policy?",
    answer:
      "We offer complimentary insured shipping across India on qualifying catalog orders. Once placed, orders are dispatched within 2–3 business days with live tracking details emailed to you.",
    category: "Shipping",
    sort_order: 2,
    is_active: true,
  },
  {
    question: "What is your return & exchange policy?",
    answer:
      "Non-custom catalog rugs in original, unused condition are eligible for a return or exchange request within 14 days of delivery. Custom-sized or Rug Studio bespoke pieces are crafted to order and are final sale.",
    category: "Returns",
    sort_order: 3,
    is_active: true,
  },
  {
    question: "Can I order a custom-sized or custom-coloured rug?",
    answer:
      "Yes! Launch our interactive Rug Studio (/rug-studio) to adjust dimensions and wool yarn colours, or book a private video consultation via /appointment to collaborate directly with our design consultants.",
    category: "Bespoke",
    sort_order: 4,
    is_active: true,
  },
]

export const DEFAULT_GUIDE_CHAPTERS = [
  {
    slug: "living-room",
    title: "Living Room",
    hero_image: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Classic Anchor",
        recommendedSize: "8×10 ft or 9×12 ft",
        tip: "Front legs of sofa & chairs rest 6–8 inches onto the rug; back legs stay off.",
        image: "/images/guide/living-classic.svg",
        description:
          "Ensure the front legs of your sofa and accent chairs rest comfortably on the rug. This bridges the seating group together while letting the surrounding hardwood or stone breathe.",
      },
      {
        title: "The Island Layout",
        recommendedSize: "10×14 ft or 12×15 ft",
        tip: "All furniture legs sit completely on the rug with 18–24 inches of bare floor around.",
        image: "/images/guide/living-island.svg",
        description:
          "For expansive living rooms and open floor plans, an oversized rug unifies the entire seating arrangement—forming a singular, cohesive island of luxury.",
      },
    ],
    sort_order: 0,
    is_active: true,
  },
  {
    slug: "bedroom",
    title: "Bedroom",
    hero_image: "https://images.unsplash.com/photo-1560185007-cde436f6a4d0?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Grand Foundation",
        recommendedSize: "8×10 ft (Queen) · 9×12 ft (King)",
        tip: "Place two-thirds of the rug under the bed, stopping just ahead of the nightstands.",
        image: "/images/guide/bedroom-grand.svg",
        description:
          "Frame your sanctuary by placing the lower two-thirds of the rug perpendicular beneath the bed, leaving 24–30 inches of plush pile extending along both sides and the foot.",
      },
      {
        title: "The Twin Runners",
        recommendedSize: "2.5×8 ft or 3×10 ft Pair",
        tip: "Align runners parallel to the bed, 3–4 inches clear of the bed frame.",
        image: "/images/guide/bedroom-runners.svg",
        description:
          "Matching hand-knotted runners flanking either side of the bed offer tailored symmetry and effortless maintenance, ideal for intimate suites or statement hardwood floors.",
      },
    ],
    sort_order: 1,
    is_active: true,
  },
  {
    slug: "dining-room",
    title: "Dining Room",
    hero_image: "/images/guide/dining-hero.jpg",
    layouts: [
      {
        title: "The Full Extension",
        recommendedSize: "9×12 ft or 10×14 ft",
        tip: "Allow 24–30 inches of extra rug beyond all four sides of the table for pulled-out chairs.",
        image: "/images/guide/dining-extension.svg",
        description:
          "Leave at least 24 inches of rug extending beyond every side of the dining table so chair legs glide smoothly without catching the edge when guests sit or stand.",
      },
      {
        title: "The Round Sanctuary",
        recommendedSize: "8 ft or 10 ft Round",
        tip: "Add 48–60 inches to your round table's diameter to find your ideal round rug size.",
        image: "/images/guide/dining-round.svg",
        description:
          "Pair a circular or square dining table with a generously scaled round rug to echo the geometry of the room and soften architectural angles.",
      },
    ],
    sort_order: 2,
    is_active: true,
  },
  {
    slug: "kitchen",
    title: "Kitchen",
    hero_image: "https://images.unsplash.com/photo-1556911220-bff31c812dba?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Galley & Island Runner",
        recommendedSize: "2.5×8 ft or 3×10 ft Runner",
        tip: "Choose low-pile wool or flatweave; leave 3–4 inches clearance from cabinet toe-kicks.",
        image: "/images/guide/kitchen-runner.svg",
        description:
          "Place a durable, low-pile runner between your kitchen island and prep counter to cushion standing work zones while resisting stains and easy vacuuming.",
      },
      {
        title: "The Breakfast Nook",
        recommendedSize: "5×7 ft or 6 ft Round",
        tip: "Flatweave or tight-knotted wool resists crumbs and lets café chairs slide easily.",
        image: "/images/guide/kitchen-nook.svg",
        description:
          "Define a sunlit breakfast corner or bistro table with a compact flatweave rug that adds warmth without obstructing nearby cabinetry or doors.",
      },
    ],
    sort_order: 3,
    is_active: true,
  },
  {
    slug: "hallway-entryway",
    title: "Hallway & Entryway",
    hero_image: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Grand Welcome Runner",
        recommendedSize: "2.5×10 ft or 3×12 ft",
        tip: "Leave 4–6 inches of bare floor visible along both walls and 12–18 inches at each end.",
        image: "/images/guide/hallway-runner.svg",
        description:
          "Frame your corridor like a gallery walkway. Proper floor margins prevent the hallway from feeling narrow while protecting high-traffic flooring.",
      },
      {
        title: "The Foyer Statement",
        recommendedSize: "5×7 ft or 6 ft Round",
        tip: "Ensure front door swing clears the rug pile height cleanly (choose flatweave or 0.3\" pile).",
        image: "/images/guide/hallway-foyer.svg",
        description:
          "In double-height foyers or square vestibules, a centered medallion or geometric rug establishes tonal harmony the moment the door opens.",
      },
    ],
    sort_order: 4,
    is_active: true,
  },
  {
    slug: "home-office",
    title: "Home Office & Study",
    hero_image: "https://images.unsplash.com/photo-1593062096033-9a26b09da705?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Executive Frame",
        recommendedSize: "6×9 ft or 8×10 ft",
        tip: "Extend the rug at least 30 inches behind the desk so your chair never rolls off the edge.",
        image: "/images/guide/office-executive.svg",
        description:
          "Center a tight-knotted wool or silk-blend rug beneath your desk and chair so seating moves smoothly while absorbing room echo.",
      },
      {
        title: "The Reading Nook",
        recommendedSize: "4×6 ft or 5×7 ft",
        tip: "Angle or center beneath a lounge chair, ottoman, and floor lamp to create a quiet zone.",
        image: "/images/guide/office-nook.svg",
        description:
          "Define a quiet library corner or lounge armchair with an accent masterpiece that introduces warmth, texture, and visual grounding.",
      },
    ],
    sort_order: 5,
    is_active: true,
  },
  {
    slug: "staircase-landing",
    title: "Staircase & Landing",
    hero_image: "https://images.unsplash.com/photo-1600573472591-ee6b68d14c68?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Tailored Stair Runner",
        recommendedSize: "26–32 in Wide Custom Runner",
        tip: "Leave 3–5 inches of wood or stone exposed on each side of the tread for a bespoke finish.",
        image: "/images/guide/staircase-runner.svg",
        description:
          "A continuous woven runner softens footsteps, reduces noise across floors, and adds slip-resistant traction on wooden or marble staircases.",
      },
      {
        title: "The Upper Landing",
        recommendedSize: "4×6 ft or 5×8 ft",
        tip: "Center the rug between stairwells and bedroom doorways with 6 inches of border clearance.",
        image: "/images/guide/staircase-landing.svg",
        description:
          "Connect upstairs bedrooms with a serene landing rug that carries your home's color story seamlessly from the ground floor up.",
      },
    ],
    sort_order: 6,
    is_active: true,
  },
  {
    slug: "lounge-veranda",
    title: "Outdoor & Sunroom",
    hero_image: "https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?q=80&w=2000&auto=format&fit=crop",
    layouts: [
      {
        title: "The Covered Veranda",
        recommendedSize: "8×10 ft or 9×12 ft",
        tip: "Opt for breathable flatweave or natural jute/wool blends in shaded, covered patios.",
        image: "/images/guide/veranda-lounge.svg",
        description:
          "Ground outdoor lounge seating and low coffee tables with a textured flatweave that invites barefoot comfort and blurs the line between indoors and garden.",
      },
      {
        title: "The Sunlit Conservatory",
        recommendedSize: "6×9 ft or 8×10 ft",
        tip: "Rotate every 6 months in bright sunrooms to ensure even, graceful natural patina.",
        image: "/images/guide/veranda-conservatory.svg",
        description:
          "In glass-walled conservatories and sunrooms, botanical-dyed rugs anchor rattan, linen, and stone with enduring warmth.",
      },
    ],
    sort_order: 7,
    is_active: true,
  },
]

