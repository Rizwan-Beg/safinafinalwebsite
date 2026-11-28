"use client";

import dynamic from "next/dynamic";

const RoomVisualizer = dynamic(
  () => import("@/components/visualizer/RoomVisualizer"),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 bg-[#0a0a0a] flex items-center justify-center text-white/50 text-sm font-serif">
        Loading Safina Room Visualizer...
      </div>
    ),
  }
);

export default function VisualizerClient() {
  return <RoomVisualizer />;
}

