"""
SAFINA Rug Catalogue Batch Processing Pipeline
Command-line runner to process catalogue rug images, extract transparent cutouts,
generate component textures, and deploy WebGL assets.

Usage:
  python3 -m Backend.rug_pipeline.batch_process --all
  python3 -m Backend.rug_pipeline.batch_process --image Frontend/next-storefront/public/images/rug-mughal-garden.jpg --id rug-mughal-garden --name "Mughal Garden Patchwork" --size 8x10

Author: Senior Computer Vision & Graphics Engineer
"""

import os
import re
import sys
import glob
import shutil
import json
import argparse
from typing import List, Dict

# Ensure project root is in path
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, "../.."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from Backend.rug_pipeline.birefnet_matting import BiRefNetMattingEngine
from Backend.rug_pipeline.rug_processor import RugProcessor

# Known catalogue rug registry with nominal dimensions and friendly names
CATALOGUE_REGISTRY: List[Dict[str, str]] = [
    {
        "id": "rug-mughal-garden",
        "name": "Mughal Garden Oriental Patchwork Rug",
        "image": "Frontend/next-storefront/public/images/rug-mughal-garden.jpg",
        "size": "8x10"
    },
    {
        "id": "rug-sheikh-safi",
        "name": "Sheikh Safi Medallion Silk & Wool Rug",
        "image": "Frontend/next-storefront/public/images/rug-sheikh-safi.jpg",
        "size": "8x10"
    },
    {
        "id": "rug-kashan",
        "name": "Traditional Kashan Royal Blue Rug",
        "image": "Frontend/next-storefront/public/images/rug-kashan.jpg",
        "size": "8x10"
    },
    {
        "id": "rug-heriz",
        "name": "Persian Heriz Rust & Indigo Rug",
        "image": "Frontend/next-storefront/public/images/rug-heriz.jpg",
        "size": "8x10"
    },
    {
        "id": "rug-isfahan",
        "name": "Antique Isfahan Ivory & Rose Rug",
        "image": "Frontend/next-storefront/public/images/rug-isfahan.jpg",
        "size": "6x9"
    },
    {
        "id": "rug-tabriz",
        "name": "Fine Tabriz Medallion Rug",
        "image": "Frontend/next-storefront/public/images/rug-tabriz.jpg",
        "size": "8x10"
    },
    {
        "id": "rug-nain",
        "name": "Nain Habibian Ivory Silk Rug",
        "image": "Frontend/next-storefront/public/images/rug-nain.jpg",
        "size": "5x7"
    },
    {
        "id": "rug-gabbeh",
        "name": "Nomadic Gabbeh Amber Gold Rug",
        "image": "Frontend/next-storefront/public/images/rug-gabbeh.jpg",
        "size": "6x9"
    },
    {
        "id": "rug-kerman",
        "name": "Vintage Kerman Lavar Floral Rug",
        "image": "Frontend/next-storefront/public/images/rug-kerman.jpg",
        "size": "8x10"
    },
    {
        "id": "rug-mashad",
        "name": "Classic Mashad Wine Red Rug",
        "image": "Frontend/next-storefront/public/images/rug-mashad.jpg",
        "size": "8x10"
    },
    {
        "id": "rug-qum",
        "name": "Qum Masterpiece Pure Silk Rug",
        "image": "Frontend/next-storefront/public/images/rug-qum.jpg",
        "size": "5x7"
    }
]

def main():
    parser = argparse.ArgumentParser(description="SAFINA Rug Product Image Preparation Pipeline")
    parser.add_argument("--image", type=str, help="Path to single input rug image")
    parser.add_argument("--id", type=str, help="Unique identifier slug for the rug")
    parser.add_argument("--name", type=str, help="Human-readable title")
    parser.add_argument("--size", type=str, default="8x10", help="Nominal size, e.g. '8x10', '6x9', '5x7'")
    parser.add_argument("--all", action="store_true", help="Process all registered catalogue rugs")
    parser.add_argument("--featured", action="store_true", help="Process the two featured rugs (Mughal Garden & Sheikh Safi)")
    args = parser.parse_args()

    # Base output paths
    pipeline_out_base = os.path.join(PROJECT_ROOT, "Backend/rug_pipeline/output")
    frontend_dest_base = os.path.join(PROJECT_ROOT, "Frontend/next-storefront/public/images/processed_rugs")

    os.makedirs(pipeline_out_base, exist_ok=True)
    os.makedirs(frontend_dest_base, exist_ok=True)

    print("[BatchRunner] Initializing BiRefNet HR-matting neural engine...")
    matting_engine = BiRefNetMattingEngine()
    processor = RugProcessor(matting_engine=matting_engine)

    tasks_to_run = []

    if args.image:
        raw_id = args.id or os.path.splitext(os.path.basename(args.image))[0]
        rug_id = re.sub(r"[^a-zA-Z0-9_-]+", "-", raw_id).strip("-") or "rug-item"
        rug_name = args.name or rug_id.replace("rug-", "").replace("-", " ").title()
        tasks_to_run.append({
            "id": rug_id,
            "name": rug_name,
            "image": args.image,
            "size": args.size
        })
    elif args.featured:
        tasks_to_run = [r for r in CATALOGUE_REGISTRY if r["id"] in ("rug-mughal-garden", "rug-sheikh-safi")]
    elif args.all:
        tasks_to_run = CATALOGUE_REGISTRY
    else:
        # Default: process featured rugs
        tasks_to_run = [r for r in CATALOGUE_REGISTRY if r["id"] in ("rug-mughal-garden", "rug-sheikh-safi")]

    print(f"[BatchRunner] Queue length: {len(tasks_to_run)} rugs.")
    results = []

    for task in tasks_to_run:
        img_path = os.path.join(PROJECT_ROOT, task["image"]) if not os.path.isabs(task["image"]) else task["image"]
        if not os.path.isfile(img_path):
            print(f"[BatchRunner] WARNING: Image not found: {img_path}. Skipping.")
            continue

        out_dir = os.path.join(pipeline_out_base, task["id"])
        meta = processor.process_rug(
            image_path=img_path,
            output_dir=out_dir,
            rug_id=task["id"],
            rug_name=task["name"],
            nominal_size=task.get("size", "8x10"),
            frontend_copy_dir=frontend_dest_base
        )
        results.append(meta)

    # Write summary manifest
    manifest_path = os.path.join(pipeline_out_base, "catalogue_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        import json
        json.dump(results, f, indent=2)

    # Also copy manifest to storefront
    shutil.copy2(manifest_path, os.path.join(frontend_dest_base, "catalogue_manifest.json"))
    print(f"\n[BatchRunner] All processing successfully finished! Manifest written to: {manifest_path}")

if __name__ == "__main__":
    main()
