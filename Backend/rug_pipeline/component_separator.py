"""
Product Component Separation Pipeline
Separates:
1. Main woven rug body (rug_body.png)
2. Top fringe (fringe_top.png) & Bottom fringe (fringe_bottom.png)
3. Combined fringe mask (fringe_mask.png)
4. Perimeter binding / overcast selvedge mask (binding_mask.png)

Author: Senior Computer Vision & Graphics Engineer
"""

import cv2
import numpy as np
from typing import Dict, Any, Optional, Tuple

class ComponentSeparator:
    """
    Decomposes a segmented rug into its architectural components:
    woven body, fringes (if present), and perimeter binding.
    All components remain spatially aligned to the original/cropped coordinate system.
    """

    @staticmethod
    def separate_components(
        rgba_image: np.ndarray,
        fringe_info: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Decomposes an RGBA image into:
        - rug_body: RGBA
        - fringe_top: Optional[RGBA]
        - fringe_bottom: Optional[RGBA]
        - fringe_mask: uint8 (0-255)
        - binding_mask: uint8 (0-255)
        """
        h, w = rgba_image.shape[:2]
        bgr = rgba_image[:, :, :3]
        alpha = rgba_image[:, :, 3].astype(np.float32) / 255.0

        top_body_y = fringe_info.get("top_body_y", 0)
        bot_body_y = fringe_info.get("bot_body_y", h)
        left_body_x = fringe_info.get("left_body_x", 0)
        right_body_x = fringe_info.get("right_body_x", w)

        # 1. Main Woven Rug Body (rug_body.png)
        body_alpha = np.zeros((h, w), dtype=np.float32)
        # Inside the body rectangle, copy original alpha (which is 1.0 in core with anti-aliased selvedge)
        body_alpha[top_body_y:bot_body_y, :] = alpha[top_body_y:bot_body_y, :]
        # Soft 1-2px feather at the horizontal end cuts
        feather = 2
        for f in range(feather):
            factor = (f + 1) / (feather + 1)
            if top_body_y + f < h:
                body_alpha[top_body_y + f, :] *= factor
            if bot_body_y - 1 - f >= 0:
                body_alpha[bot_body_y - 1 - f, :] *= factor

        rug_body_rgba = np.dstack([bgr, (body_alpha * 255.0).astype(np.uint8)])

        # 2. Fringe Separation (if present)
        has_top_fringe = fringe_info.get("has_top_fringe", False)
        has_bot_fringe = fringe_info.get("has_bot_fringe", False)

        fringe_mask = np.zeros((h, w), dtype=np.uint8)
        fringe_top_rgba: Optional[np.ndarray] = None
        fringe_bottom_rgba: Optional[np.ndarray] = None

        if has_top_fringe and fringe_info.get("top_fringe_range"):
            y0, y1 = fringe_info["top_fringe_range"]
            top_fringe_alpha = np.zeros((h, w), dtype=np.float32)
            top_fringe_alpha[:y1 + feather, :] = alpha[:y1 + feather, :]
            # Blend with body end
            for f in range(feather):
                factor = 1.0 - (f + 1) / (feather + 1)
                if y1 + f < h:
                    top_fringe_alpha[y1 + f, :] *= factor

            fringe_top_rgba = np.dstack([bgr, (top_fringe_alpha * 255.0).astype(np.uint8)])
            fringe_mask[:y1, :] = (alpha[:y1, :] * 255.0).astype(np.uint8)

        if has_bot_fringe and fringe_info.get("bottom_fringe_range"):
            y0, y1 = fringe_info["bottom_fringe_range"]
            bot_fringe_alpha = np.zeros((h, w), dtype=np.float32)
            bot_fringe_alpha[y0 - feather:, :] = alpha[y0 - feather:, :]
            for f in range(feather):
                factor = 1.0 - (f + 1) / (feather + 1)
                if y0 - 1 - f >= 0:
                    bot_fringe_alpha[y0 - 1 - f, :] *= factor

            fringe_bottom_rgba = np.dstack([bgr, (bot_fringe_alpha * 255.0).astype(np.uint8)])
            fringe_mask[y0:, :] = (alpha[y0:, :] * 255.0).astype(np.uint8)

        # 3. Perimeter Binding / Selvedge Mask (binding_mask.png)
        # Create an 8-bit mask of the 14-px perimeter band around the woven body
        body_binary = (body_alpha > 0.5).astype(np.uint8) * 255
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (15, 15))
        body_eroded = cv2.erode(body_binary, kernel, iterations=1)
        binding_mask = cv2.subtract(body_binary, body_eroded)

        return {
            "rug_body": rug_body_rgba,
            "fringe_top": fringe_top_rgba,
            "fringe_bottom": fringe_bottom_rgba,
            "fringe_mask": fringe_mask,
            "binding_mask": binding_mask,
            "has_top_fringe": has_top_fringe,
            "has_bot_fringe": has_bot_fringe,
        }

