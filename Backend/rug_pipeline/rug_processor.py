"""
SAFINA Rug Processor - Complete Pipeline Orchestrator
Processes raw rug catalogue photographs into pristine, WebGL-ready,
despilled transparent RGBA assets with component separation.

Author: Senior Computer Vision & Graphics Engineer
"""

import os
import shutil
import json
import cv2
import numpy as np
from PIL import Image
from typing import Dict, Any, Optional

from .birefnet_matting import BiRefNetMattingEngine
from .matte_refinement import MatteRefiner
from .component_separator import ComponentSeparator
from .geometry_exporter import GeometryExporter

class RugProcessor:
    """
    Unified high-precision processor for SAFINA catalogue rugs.
    """

    def __init__(self, matting_engine: Optional[BiRefNetMattingEngine] = None):
        if matting_engine is None:
            self.matting_engine = BiRefNetMattingEngine()
        else:
            self.matting_engine = matting_engine

    def process_rug(
        self,
        image_path: str,
        output_dir: str,
        rug_id: str,
        rug_name: str,
        nominal_size: str = "8x10",
        frontend_copy_dir: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Executes full pipeline for a single rug image.
        """
        print(f"\n=======================================================")
        print(f"[RugProcessor] Processing: {rug_name} ({rug_id})")
        print(f"[RugProcessor] Source: {image_path}")
        print(f"=======================================================")

        os.makedirs(output_dir, exist_ok=True)

        # 1. Load source image
        pil_img = Image.open(image_path).convert("RGB")
        orig_w, orig_h = pil_img.size
        img_bgr = cv2.imread(image_path)
        if img_bgr is None:
            # Fallback if cv2 failed to read special path
            img_bgr = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)

        # Save copy of original source image
        cv2.imwrite(os.path.join(output_dir, "original.jpg"), img_bgr)

        # 2. Run High-Resolution Neural Matting with BiRefNet_HR-matting
        print("[RugProcessor] Running BiRefNet_HR-matting neural inference...")
        raw_alpha = self.matting_engine.predict_alpha(pil_img)

        # 3. Estimate studio backdrop color
        bg_color = MatteRefiner.estimate_background_color(img_bgr, raw_alpha)
        print(f"[RugProcessor] Estimated studio background BGR: {bg_color.round(1).tolist()}")

        # 4. Matte Refinement & Fine Fiber Recovery
        print("[RugProcessor] Performing alpha matte refinement and fiber transmission recovery...")
        refined_alpha, fringe_info = MatteRefiner.refine_alpha_matte(img_bgr, raw_alpha, bg_color)
        print(f"[RugProcessor] Fringe status: has_top={fringe_info['has_top_fringe']}, has_bot={fringe_info['has_bot_fringe']}")

        # 5. Matte Color Decontamination (Despill)
        print("[RugProcessor] Applying mathematical matte color decontamination (despill)...")
        despilled_bgr = MatteRefiner.decontaminate_color(img_bgr, refined_alpha, bg_color)

        # Build full transparent RGBA image
        full_rgba = np.dstack([despilled_bgr, (refined_alpha * 255.0).astype(np.uint8)])

        # 6. Component Separation
        print("[RugProcessor] Decomposing components (body, fringe, binding)...")
        components = ComponentSeparator.separate_components(full_rgba, fringe_info)

        # 7. Compute Tight Crop Box & Crop All Assets
        print("[RugProcessor] Computing geometry and cropping with safe antialiased padding...")
        crop_box = GeometryExporter.compute_tight_crop_box(refined_alpha, safe_padding=4)
        print(f"[RugProcessor] Crop box (x0, y0, x1, y1): {crop_box} from ({orig_w}, {orig_h})")

        cropped_full_rgba = GeometryExporter.crop_asset(full_rgba, crop_box)
        cropped_rug_body = GeometryExporter.crop_asset(components["rug_body"], crop_box)
        cropped_fringe_top = GeometryExporter.crop_asset(components["fringe_top"], crop_box)
        cropped_fringe_bottom = GeometryExporter.crop_asset(components["fringe_bottom"], crop_box)
        cropped_fringe_mask = GeometryExporter.crop_asset(components["fringe_mask"], crop_box)
        cropped_binding_mask = GeometryExporter.crop_asset(components["binding_mask"], crop_box)

        # 8. Save Processed Product Assets
        print("[RugProcessor] Saving transparent RGBA assets...")
        cv2.imwrite(os.path.join(output_dir, "rug_transparent.png"), cropped_full_rgba)
        cv2.imwrite(os.path.join(output_dir, "rug_body.png"), cropped_rug_body)
        cv2.imwrite(os.path.join(output_dir, "binding_mask.png"), cropped_binding_mask)

        if cropped_fringe_top is not None:
            cv2.imwrite(os.path.join(output_dir, "fringe_top.png"), cropped_fringe_top)
        if cropped_fringe_bottom is not None:
            cv2.imwrite(os.path.join(output_dir, "fringe_bottom.png"), cropped_fringe_bottom)
        if fringe_info["has_fringe"] and cropped_fringe_mask is not None:
            cv2.imwrite(os.path.join(output_dir, "fringe_mask.png"), cropped_fringe_mask)

        # 9. Generate Multi-Background Validation Composite Sheet
        print("[RugProcessor] Generating multi-background verification sheet...")
        self._generate_validation_sheet(
            img_bgr,
            cropped_full_rgba,
            crop_box,
            os.path.join(output_dir, "validation_composite.jpg")
        )

        # 10. Generate and Save Metadata JSON
        metadata = GeometryExporter.generate_metadata(
            rug_id=rug_id,
            rug_name=rug_name,
            original_size=(orig_w, orig_h),
            crop_box=crop_box,
            fringe_info=fringe_info,
            nominal_size=nominal_size
        )
        metadata_path = os.path.join(output_dir, "rug_metadata.json")
        with open(metadata_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, indent=2)

        # 11. Optionally copy to Next.js storefront public folder
        if frontend_copy_dir:
            dest_dir = os.path.join(frontend_copy_dir, rug_id)
            os.makedirs(dest_dir, exist_ok=True)
            for item in os.listdir(output_dir):
                s_path = os.path.join(output_dir, item)
                d_path = os.path.join(dest_dir, item)
                if os.path.isfile(s_path):
                    shutil.copy2(s_path, d_path)
            print(f"[RugProcessor] Assets successfully synced to storefront: {dest_dir}")

        print(f"[RugProcessor] Processing complete for {rug_id}!\n")
        return metadata

    def _generate_validation_sheet(
        self,
        original_bgr: np.ndarray,
        cropped_rgba: np.ndarray,
        crop_box: tuple,
        save_path: str
    ):
        """
        Creates a high-resolution 4-panel proof sheet verifying:
        1. Original photograph
        2. Checkered pattern (verifying genuine partial alpha & fringe transparency)
        3. Pure pitch black background (verifying zero white halos / perfect despill)
        4. Dark hardwood floor background (verifying photorealistic in-room WebGL blending)
        """
        ch, cw = cropped_rgba.shape[:2]
        crop_bgr = cropped_rgba[:, :, :3].astype(np.float32)
        crop_a = (cropped_rgba[:, :, 3].astype(np.float32) / 255.0)[:, :, None]

        # 1. Panel 1: Original cropped
        p1 = crop_bgr.astype(np.uint8)

        # 2. Panel 2: Checkered background
        tile_size = 24
        check_y = (np.arange(ch) // tile_size) % 2
        check_x = (np.arange(cw) // tile_size) % 2
        grid = (check_y[:, None] ^ check_x[None, :])
        check_bg = np.where(grid[:, :, None], 230.0, 180.0).astype(np.float32)
        p2 = (crop_bgr * crop_a + check_bg * (1.0 - crop_a)).astype(np.uint8)

        # 3. Panel 3: Pitch black background (halo test)
        black_bg = np.zeros((ch, cw, 3), dtype=np.float32)
        p3 = (crop_bgr * crop_a + black_bg * (1.0 - crop_a)).astype(np.uint8)

        # 4. Panel 4: Rich dark hardwood floor simulation
        y_grad = np.linspace(0.85, 1.15, ch)[:, None, None]
        wood_base = np.array([32.0, 48.0, 78.0], dtype=np.float32) # Dark warm oak in BGR
        wood_bg = np.tile(wood_base, (ch, cw, 1)) * y_grad
        # Subtle wood grain stripes
        x_stripe = (np.sin(np.arange(cw) * 0.15) * 8.0)[:, None]
        wood_bg = np.clip(wood_bg + x_stripe[None, :, :], 0.0, 255.0)
        p4 = (crop_bgr * crop_a + wood_bg * (1.0 - crop_a)).astype(np.uint8)

        # Add title headers to panels
        def add_label(img, text):
            vis = img.copy()
            cv2.rectangle(vis, (0, 0), (cw, 34), (18, 18, 22), -1)
            cv2.putText(vis, text, (12, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (240, 240, 240), 2, cv2.LINE_AA)
            return vis

        lp1 = add_label(p1, "1. Source Image")
        lp2 = add_label(p2, "2. Transparent Alpha (Checkered)")
        lp3 = add_label(p3, "3. Black BG (Zero White Halo Proof)")
        lp4 = add_label(p4, "4. Hardwood Floor Compositing")

        # Top row: Panel 1 & 2, Bottom row: Panel 3 & 4
        top_row = np.hstack([lp1, lp2])
        bot_row = np.hstack([lp3, lp4])
        sheet = np.vstack([top_row, bot_row])

        # Downsample slightly if sheet is enormous (> 2400px wide)
        if sheet.shape[1] > 2400:
            scale = 2400.0 / sheet.shape[1]
            sheet = cv2.resize(sheet, (0, 0), fx=scale, fy=scale, interpolation=cv2.INTER_AREA)

        cv2.imwrite(save_path, sheet, [cv2.IMWRITE_JPEG_QUALITY, 94])

