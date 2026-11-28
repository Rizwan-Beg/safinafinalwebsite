import type { Metadata } from "next";
import VisualizerClient from "./VisualizerClient";

export const metadata: Metadata = {
  title: "AI Rug Visualizer | Safina Carpets",
  description: "Experience our handcrafted luxury rugs in your own room with our interactive WebGL visualizer.",
};

export default function VisualizerPage() {
  return <VisualizerClient />;
}
