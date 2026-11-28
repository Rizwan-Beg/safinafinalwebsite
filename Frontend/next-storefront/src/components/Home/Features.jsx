"use client";
import React from 'react';
import { Truck, ShieldCheck, Leaf, Heart } from 'lucide-react';
import { motion } from 'framer-motion';
import { useCms } from '../../context/CmsContext';

const ICON_MAP = {
  Truck: <Truck size={32} strokeWidth={1} />,
  ShieldCheck: <ShieldCheck size={32} strokeWidth={1} />,
  Leaf: <Leaf size={32} strokeWidth={1} />,
  Heart: <Heart size={32} strokeWidth={1} />,
};

const Features = () => {
  const { homepage } = useCms();
  const cmsItems = homepage?.features?.items;

  const defaultFeatures = [
    {
      icon: "Truck",
      title: "Global Shipping",
      description: "White-glove delivery service to over 50 countries worldwide."
    },
    {
      icon: "ShieldCheck",
      title: "Authenticity Guaranteed",
      description: "Each piece comes with a certified certificate of origin and age."
    },
    {
      icon: "Leaf",
      title: "Natural Dyes",
      description: "We use only organic pigments derived from plants and minerals."
    },
    {
      icon: "Heart",
      title: "Ethical Sourcing",
      description: "Supporting weaving communities and ensuring fair trade practices."
    }
  ];

  const features = (cmsItems?.length ? cmsItems : defaultFeatures).map((f) => ({
    ...f,
    iconNode: ICON_MAP[f.icon] || <ShieldCheck size={32} strokeWidth={1} />,
  }));

  return (
    <section className="py-24 bg-shibumi-light-gray">
      <div className="max-w-[1200px] mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12">
          {features.map((feature, i) => (
            <motion.div
              key={feature.title}
              className="text-center space-y-4"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: i * 0.1 }}
            >
              <div className="flex justify-center text-shibumi-brown">
                {feature.iconNode}
              </div>
              <h3 className="font-serif text-xl text-shibumi-black">{feature.title}</h3>
              <p className="text-shibumi-medium-gray text-sm font-light leading-relaxed">
                {feature.description}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Features;
