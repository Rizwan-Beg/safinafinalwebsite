"use client";
import React from 'react';
import Hero from '../Hero/Hero';
import SubHero from './SubHero';
import VideoSection from './VideoSection';
import Masterpieces from './Masterpieces';
import Features from './Features';
import Blog from './Blog';
import ShopColor from '../ShopColor/ShopColor';
import RugVisual from '../RugVisual/RugVisual';
import MeetManuf from '../MeetManuf/MeetManuf';
import ShopSize from '../ShopSize/ShopSize';
import ShopMaterial from '../ShopMaterial/ShopMaterial';
import Story from '../Story/Story';
import BeginJourney from './BeginJourney';
import { useCms } from '../../context/CmsContext';

const DEFAULT_ORDER = [
  { id: "hero", enabled: true },
  { id: "meetManuf", enabled: true },
  { id: "subHero", enabled: true },
  { id: "videoSection", enabled: true },
  { id: "masterpieces", enabled: true },
  { id: "rugVisual", enabled: true },
  { id: "features", enabled: true },
  { id: "blog", enabled: true },
  { id: "shopColor", enabled: true },
  { id: "shopSize", enabled: true },
  { id: "shopMaterial", enabled: true },
  { id: "story", enabled: true },
  { id: "beginJourney", enabled: true },
];

const SECTION_MAP = {
  hero: <Hero />,
  meetManuf: <div id="meet-manuf"><MeetManuf /></div>,
  subHero: <SubHero />,
  videoSection: <VideoSection />,
  masterpieces: <Masterpieces />,
  rugVisual: <RugVisual />,
  features: <Features />,
  blog: <Blog />,
  shopColor: <ShopColor />,
  shopSize: <ShopSize />,
  shopMaterial: <ShopMaterial />,
  story: <Story />,
  beginJourney: <BeginJourney />,
};

const HomeNew = () => {
  const { homepage } = useCms();
  const sectionOrder = homepage?.sections?.order?.length
    ? homepage.sections.order
    : DEFAULT_ORDER;

  return (
    <div className="bg-white">
      {sectionOrder.map((sec) => {
        if (sec.enabled === false) return null;
        const component = SECTION_MAP[sec.id];
        if (!component) return null;
        return <React.Fragment key={sec.id}>{component}</React.Fragment>;
      })}
    </div>
  );
};

export default HomeNew;
