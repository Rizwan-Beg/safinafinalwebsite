"""
Matte Refinement & Edge Decontamination (Despill) Pipeline
Senior Computer Vision & Graphics Engineer
Preserves fine wool fibers, white fringe threads, eliminates white halos,
and prevents background color contamination for photorealistic WebGL rendering.
"""

import cv2
import numpy as np
from typing import Tuple, Dict, Any

class MatteRefiner:
    """
    Sub-pixel matte refiner and color despill engine.
    Ensures zero white haloing when composited over dark or variable room floors.
    """

    @staticmethod
    def estimate_background_color(image_bgr: np.ndarray, alpha_initial: np.ndarray) -> np.ndarray:
        """
        Estimates the studio backdrop color from guaranteed background regions (edges/corners).
        """
        h, w = image_bgr.shape[:2]
        margin = max(10, min(h, w) // 30)
        border_mask = np.zeros((h, w), dtype=bool)
        border_mask[:margin, :] = True
        border_mask[-margin:, :] = True
        border_mask[:, :margin] = True
        border_mask[:, -margin:] = True

        bg_candidates = border_mask & (alpha_initial < 0.05)
        if np.sum(bg_candidates) > 100:
            bg_color = image_bgr[bg_candidates].mean(axis=0)
        else:
            corners = np.vstack([
                image_bgr[:8, :8].reshape(-1, 3),
                image_bgr[:8, -8:].reshape(-1, 3),
                image_bgr[-8:, :8].reshape(-1, 3),
                image_bgr[-8:, -8:].reshape(-1, 3)
            ])
            bg_color = corners.mean(axis=0)

        return bg_color.astype(np.float32)

    @staticmethod
    def detect_fringe_extents(image_bgr: np.ndarray, bg_color: np.ndarray) -> Dict[str, Any]:
        """
        Detects top and bottom fringe extents by analyzing the horizontal cross-sections
        and the distinct transition between woven pile / finish band and fringe fibers.
        """
        h, w = image_bgr.shape[:2]
        diff_from_bg = np.linalg.norm(image_bgr.astype(np.float32) - bg_color, axis=2)

        # Row-wise mean difference from studio background
        row_diff = diff_from_bg.mean(axis=1)

        # Visible rug content begins where row_diff > 12.0
        visible_rows = np.where(row_diff > 12.0)[0]
        if len(visible_rows) == 0:
            return {
                "has_fringe": False,
                "top_fringe": None,
                "bottom_fringe": None,
                "body_bounds": (0, h),
                "top_body_y": 0,
                "bot_body_y": h,
                "y_min_visible": 0,
                "y_max_visible": h,
                "has_top_fringe": False,
                "has_bot_fringe": False
            }

        y_min = int(visible_rows[0])
        y_max = int(visible_rows[-1])

        # Solid woven finish band / pile boundary has strong contrast (row_diff > 180.0)
        top_body_y = y_min
        for y in range(y_min, min(y_min + int(h * 0.15), h)):
            if row_diff[y] > 180.0:
                top_body_y = y
                break

        bot_body_y = y_max
        for y in range(y_max, max(y_max - int(h * 0.15), 0), -1):
            if row_diff[y] > 180.0:
                bot_body_y = y
                break

        # Fringe detection: fringe exists if there are fiber rows before top_body_y or after bot_body_y
        has_top_fringe = (top_body_y - y_min) >= 5
        has_bot_fringe = (y_max - bot_body_y) >= 5

        return {
            "has_fringe": has_top_fringe or has_bot_fringe,
            "y_min_visible": y_min,
            "y_max_visible": y_max,
            "top_body_y": top_body_y,
            "bot_body_y": bot_body_y,
            "has_top_fringe": has_top_fringe,
            "has_bot_fringe": has_bot_fringe,
            "top_fringe_range": (y_min, top_body_y) if has_top_fringe else None,
            "bottom_fringe_range": (bot_body_y, y_max) if has_bot_fringe else None
        }

    @classmethod
    def refine_alpha_matte(
        cls,
        image_bgr: np.ndarray,
        raw_alpha: np.ndarray,
        bg_color: np.ndarray
    ) -> Tuple[np.ndarray, Dict[str, Any]]:
        """
        Refines the alpha matte by:
        1. Guaranteeing 100% solid alpha inside the woven rug body (no holes in white pile motifs).
        2. Recovering sub-pixel fringe fibers at top and bottom ends using physical optical transmission.
        3. Suppressing background noise and antialiasing boundary edges.
        """
        h, w = image_bgr.shape[:2]
        fringe_info = cls.detect_fringe_extents(image_bgr, bg_color)
        alpha = raw_alpha.copy()

        top_body_y = fringe_info["top_body_y"]
        bot_body_y = fringe_info["bot_body_y"]

        # 1. Interior Rug Body Protection:
        # Inside the rectangular woven body, find left and right selvedge bounds
        diff_from_bg = np.linalg.norm(image_bgr.astype(np.float32) - bg_color, axis=2)
        col_diff = diff_from_bg[top_body_y:bot_body_y, :].mean(axis=0)
        body_cols = np.where(col_diff > 100.0)[0]

        if len(body_cols) > 0:
            left_body_x = int(body_cols[0])
            right_body_x = int(body_cols[-1])
        else:
            left_body_x = int(w * 0.03)
            right_body_x = int(w * 0.97)

        fringe_info["left_body_x"] = left_body_x
        fringe_info["right_body_x"] = right_body_x

        # Woven inner core: shrink inward slightly to safely protect white pile motifs
        pad = 4
        core_y1 = min(top_body_y + pad, bot_body_y)
        core_y2 = max(bot_body_y - pad, core_y1)
        core_x1 = min(left_body_x + pad, right_body_x)
        core_x2 = max(right_body_x - pad, core_x1)

        # Rug core is 100% solid opacity
        alpha[core_y1:core_y2, core_x1:core_x2] = 1.0

        # 2. Fringe Fiber Optical Transmission Recovery:
        # In the top and bottom fringe bands, compute physical fiber transmission
        def recover_fringe_band(y_start, y_end):
            if y_end <= y_start:
                return
            band_img = image_bgr[y_start:y_end, left_body_x:right_body_x].astype(np.float32)
            band_diff = np.linalg.norm(band_img - bg_color, axis=2)
            # Physical fiber opacity model
            fiber_alpha = np.clip(band_diff / 75.0, 0.0, 1.0)
            fiber_alpha = np.where(band_diff < 10.0, 0.0, fiber_alpha)
            current_alpha = alpha[y_start:y_end, left_body_x:right_body_x]
            alpha[y_start:y_end, left_body_x:right_body_x] = np.maximum(current_alpha, fiber_alpha)

        if fringe_info["has_top_fringe"]:
            recover_fringe_band(fringe_info["top_fringe_range"][0], fringe_info["top_fringe_range"][1])

        if fringe_info["has_bot_fringe"]:
            recover_fringe_band(fringe_info["bottom_fringe_range"][0], fringe_info["bottom_fringe_range"][1])

        # 3. Clean outer background noise:
        clean_y_min = max(0, fringe_info["y_min_visible"])
        clean_y_max = min(h, fringe_info["y_max_visible"] + 1)
        clean_x_min = max(0, left_body_x - 6)
        clean_x_max = min(w, right_body_x + 6)

        alpha[:clean_y_min, :] = 0.0
        alpha[clean_y_max:, :] = 0.0
        alpha[:, :clean_x_min] = 0.0
        alpha[:, clean_x_max:] = 0.0

        alpha = np.clip(alpha, 0.0, 1.0)
        return alpha, fringe_info

    @staticmethod
    def decontaminate_color(
        image_bgr: np.ndarray,
        alpha: np.ndarray,
        bg_color: np.ndarray
    ) -> np.ndarray:
        """
        Mathematical matte color decontamination (despill):
        Observed = alpha * True_FG + (1 - alpha) * Studio_BG
        => True_FG = (Observed - (1 - alpha) * Studio_BG) / alpha

        Eliminates the white studio halo from boundary pixels and fringe threads.
        """
        img_f = image_bgr.astype(np.float32)
        despilled = img_f.copy()

        transition_mask = (alpha > 0.01) & (alpha < 0.99)
        if not np.any(transition_mask):
            return image_bgr

        a_eff = np.maximum(alpha, 0.08)[:, :, None]

        for c in range(3):
            bg_c = bg_color[c]
            fg_calc = (img_f[:, :, c] - (1.0 - alpha) * bg_c) / a_eff[:, :, 0]
            w_blend = np.clip((alpha - 0.02) / 0.12, 0.0, 1.0)
            despilled[:, :, c] = np.where(
                transition_mask,
                np.clip(w_blend * fg_calc + (1.0 - w_blend) * img_f[:, :, c], 0.0, 255.0),
                img_f[:, :, c]
            )

        return np.clip(despilled, 0.0, 255.0).astype(np.uint8)
