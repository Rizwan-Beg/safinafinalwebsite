"""
Product Geometry and Metadata Exporter
Computes tight bounding boxes, removes surrounding studio margins with safe padding,
and exports authoritative JSON metadata matching SAFINA catalogue specifications.

Author: Senior Computer Vision & Graphics Engineer
"""

import json
import os
import cv2
import numpy as np
from typing import Dict, Any, Tuple, Optional

# Standard imperial to metric conversion
FT_TO_M = 0.3048

# Standard catalogue dimension mappings
CATALOGUE_DIMENSIONS = {
    "2x3": (2.0, 3.0),
    "3x5": (3.0, 5.0),
    "4x6": (4.0, 6.0),
    "5x7": (5.0, 7.0),
    "5x8": (5.0, 8.0),
    "6x9": (6.0, 9.0),
    "8x10": (8.0, 10.0),
    "9x12": (9.0, 12.0),
    "10x14": (10.0, 14.0)
}

class GeometryExporter:
    """
    Computes precise bounding boxes, applies tight safe-padded crops,
    and exports comprehensive metadata.
    """

    @staticmethod
    def compute_tight_crop_box(
        alpha: np.ndarray,
        safe_padding: int = 4
    ) -> Tuple[int, int, int, int]:
        """
        Determines the outer bounding box of visible rug content (alpha > 0.02)
        with minimal safe padding to prevent fringe clipping.
        Returns (x_min, y_min, x_max, y_max).
        """
        h, w = alpha.shape[:2]
        visible_mask = alpha > 0.02
        ys, xs = np.where(visible_mask)

        if len(ys) == 0:
            return 0, 0, w, h

        y_min = max(0, int(ys.min()) - safe_padding)
        y_max = min(h, int(ys.max()) + 1 + safe_padding)
        x_min = max(0, int(xs.min()) - safe_padding)
        x_max = min(w, int(xs.max()) + 1 + safe_padding)

        return x_min, y_min, x_max, y_max

    @staticmethod
    def crop_asset(asset: Optional[np.ndarray], crop_box: Tuple[int, int, int, int]) -> Optional[np.ndarray]:
        if asset is None:
            return None
        x_min, y_min, x_max, y_max = crop_box
        return asset[y_min:y_max, x_min:x_max].copy()

    @classmethod
    def generate_metadata(
        cls,
        rug_id: str,
        rug_name: str,
        original_size: Tuple[int, int], # (w, h)
        crop_box: Tuple[int, int, int, int],
        fringe_info: Dict[str, Any],
        nominal_size: str = "8x10"
    ) -> Dict[str, Any]:
        """
        Builds the authoritative metadata JSON dictionary.
        """
        orig_w, orig_h = original_size
        x_min, y_min, x_max, y_max = crop_box
        crop_w = x_max - x_min
        crop_h = y_max - y_min

        # Body bounding box relative to the cropped asset
        top_body_y = fringe_info.get("top_body_y", y_min)
        bot_body_y = fringe_info.get("bot_body_y", y_max)
        left_body_x = fringe_info.get("left_body_x", x_min)
        right_body_x = fringe_info.get("right_body_x", x_max)

        body_box_in_crop = [
            max(0, left_body_x - x_min),
            max(0, top_body_y - y_min),
            min(crop_w, right_body_x - x_min),
            min(crop_h, bot_body_y - y_min)
        ]

        # Metric dimensions
        size_key = nominal_size.lower().replace(" ", "").replace("ft", "").replace("'", "")
        if "x" in size_key and size_key in CATALOGUE_DIMENSIONS:
            width_ft, length_ft = CATALOGUE_DIMENSIONS[size_key]
        else:
            width_ft, length_ft = (8.0, 10.0)

        width_m = round(width_ft * FT_TO_M, 4)
        length_m = round(length_ft * FT_TO_M, 4)

        has_top_fringe = fringe_info.get("has_top_fringe", False)
        has_bot_fringe = fringe_info.get("has_bot_fringe", False)
        has_fringe = has_top_fringe or has_bot_fringe

        fringe_top_length_px = max(0, top_body_y - y_min) if has_top_fringe else 0
        fringe_bot_length_px = max(0, y_max - bot_body_y) if has_bot_fringe else 0

        metadata = {
            "rug_id": rug_id,
            "name": rug_name,
            "nominal_size_label": f"{int(width_ft)} × {int(length_ft)} ft",
            "physical_dimensions": {
                "width_ft": width_ft,
                "length_ft": length_ft,
                "width_m": width_m,
                "length_m": length_m,
                "fringe_included_in_dimensions": False,
                "standard_industry_note": "Declared dimensions define the woven body. Fringe extends outward by ~2-3 inches at ends."
            },
            "geometry": {
                "original_resolution": [orig_w, orig_h],
                "cropped_resolution": [crop_w, crop_h],
                "crop_box_original": [x_min, y_min, x_max, y_max],
                "body_box_in_crop": body_box_in_crop,
                "aspect_ratio_cropped": round(crop_w / crop_h, 4),
                "aspect_ratio_body": round((body_box_in_crop[2] - body_box_in_crop[0]) / max(1, body_box_in_crop[3] - body_box_in_crop[1]), 4)
            },
            "components": {
                "has_fringe": has_fringe,
                "has_top_fringe": has_top_fringe,
                "has_bottom_fringe": has_bot_fringe,
                "fringe_top_length_px": fringe_top_length_px,
                "fringe_bottom_length_px": fringe_bot_length_px,
                "assets": {
                    "complete_rug": "rug_transparent.png",
                    "rug_body": "rug_body.png",
                    "fringe_top": "fringe_top.png" if has_top_fringe else None,
                    "fringe_bottom": "fringe_bottom.png" if has_bot_fringe else None,
                    "fringe_mask": "fringe_mask.png" if has_fringe else None,
                    "binding_mask": "binding_mask.png"
                }
            },
            "pipeline": {
                "model": "ZhengPeng7/BiRefNet_HR-matting",
                "matting_mode": "High-Resolution Neural Matting with Sub-Pixel Fiber Transmission",
                "alpha_format": "Straight RGBA (Unpremultiplied)",
                "despill_applied": True,
                "anti_aliasing": "Antialiased continuous partial transparency"
            }
        }

        return metadata

