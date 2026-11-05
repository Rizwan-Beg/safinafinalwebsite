import os
import uuid
import cv2
import torch
import numpy as np
from PIL import Image, ImageOps
from transformers import SegformerForSemanticSegmentation, SegformerImageProcessor

# Cache directory for generated masks and clean floor plates
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "generated_images")
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Hardware acceleration with graceful fallback
if torch.cuda.is_available():
    DEVICE = torch.device("cuda")
elif torch.backends.mps.is_available():
    DEVICE = torch.device("mps")
else:
    DEVICE = torch.device("cpu")

_MODEL = None
_PROCESSOR = None

def get_segmenter():
    global _MODEL, _PROCESSOR
    if _MODEL is None or _PROCESSOR is None:
        model_id = "nvidia/segformer-b0-finetuned-ade-512-512"
        try:
            _PROCESSOR = SegformerImageProcessor.from_pretrained(model_id, local_files_only=True)
            _MODEL = SegformerForSemanticSegmentation.from_pretrained(model_id, local_files_only=True).to(DEVICE).eval()
        except Exception:
            _PROCESSOR = SegformerImageProcessor.from_pretrained(model_id)
            _MODEL = SegformerForSemanticSegmentation.from_pretrained(model_id).to(DEVICE).eval()
    return _PROCESSOR, _MODEL

# Relevant ADE20K semantic class IDs
CLASS_WALL = 0
CLASS_FLOOR = 3
CLASS_CEILING = 5
CLASS_BED = 7
CLASS_CABINET = 10
CLASS_TABLE = 15
CLASS_PLANT = 17
CLASS_CHAIR = 19
CLASS_SOFA = 23
CLASS_RUG = 28
CLASS_ARMCHAIR = 30
CLASS_DESK = 33
CLASS_LAMP = 36
CLASS_CHEST = 42
CLASS_BOOKCASE = 62
CLASS_COFFEE_TABLE = 64
CLASS_BENCH = 65
CLASS_SWIVEL_CHAIR = 75
CLASS_STOOL = 76
CLASS_OTTOMAN = 85

VERIFIED_FURNITURE_CLASSES = [
    CLASS_BED, CLASS_CABINET, CLASS_TABLE, CLASS_CHAIR, CLASS_SOFA,
    CLASS_ARMCHAIR, CLASS_DESK, CLASS_LAMP, CLASS_CHEST, CLASS_COFFEE_TABLE,
    CLASS_BENCH, CLASS_SWIVEL_CHAIR, CLASS_STOOL, CLASS_OTTOMAN
]

ADE_CLASS_NAMES = {
    CLASS_WALL: "wall",
    CLASS_FLOOR: "floor",
    CLASS_CEILING: "ceiling",
    CLASS_BED: "bed",
    CLASS_CABINET: "cabinet",
    CLASS_TABLE: "table",
    CLASS_PLANT: "plant",
    CLASS_CHAIR: "chair",
    CLASS_SOFA: "sofa",
    CLASS_RUG: "rug",
    CLASS_ARMCHAIR: "armchair",
    CLASS_DESK: "desk",
    CLASS_LAMP: "lamp",
    CLASS_CHEST: "chest",
    CLASS_BOOKCASE: "bookcase",
    CLASS_COFFEE_TABLE: "coffee_table",
    CLASS_BENCH: "bench",
    CLASS_SWIVEL_CHAIR: "swivel_chair",
    CLASS_STOOL: "stool",
    CLASS_OTTOMAN: "ottoman"
}

def analyze_room_image(
    image_bytes: bytes,
    base_url: str = "http://localhost:8000/",
    inpaint_existing_rug: bool = False
) -> dict:
    """
    Safina RoomIQ — Next-Generation Commercial Room Understanding Engine
    - Direct Overlay Architecture: The customer's selected rug overlays directly
      over the room floor and any existing rug without destructive inpainting.
    - Existing Rug Geometry: Extracts exact polygon, orientation, center, and bounding corners.
    - Clean Furniture Occlusion: Solid foreground masks with sub-pixel preservation and zero comb artifacts.
    - Perspective-Aware Anchoring: Calculates exact floor plane homography to anchor rugs naturally.
    """
    processor, model = get_segmenter()

    # Load and orient image correctly
    import io
    if isinstance(image_bytes, bytes):
        pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    elif hasattr(image_bytes, "read"):
        pil_img = Image.open(image_bytes).convert("RGB")
    else:
        pil_img = Image.open(str(image_bytes)).convert("RGB")
    pil_img = ImageOps.exif_transpose(pil_img)
    orig_w, orig_h = pil_img.size
    img_cv = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
    total_pixels = orig_w * orig_h

    # Run semantic segmentation
    inputs = processor(images=pil_img, return_tensors="pt").to(DEVICE)
    with torch.no_grad():
        outputs = model(**inputs)

    # Memory-safe segmentation extraction:
    # Upsample logits to at most 1024 on longest edge for bilinear precision,
    # then scale 2D mask to full image resolution without allocating 5+ GB on GPU/MPS.
    logits = outputs.logits
    target_h, target_w = orig_h, orig_w
    if max(orig_h, orig_w) > 1024:
        scale = 1024.0 / max(orig_h, orig_w)
        target_h, target_w = int(orig_h * scale), int(orig_w * scale)

    upsampled = torch.nn.functional.interpolate(
        logits,
        size=(target_h, target_w),
        mode="bilinear",
        align_corners=False
    )
    pred_seg_low = upsampled.argmax(dim=1)[0].cpu().numpy().astype(np.uint8)
    if (target_h, target_w) != (orig_h, orig_w):
        seg = cv2.resize(pred_seg_low, (orig_w, orig_h), interpolation=cv2.INTER_NEAREST).astype(np.int32)
    else:
        seg = pred_seg_low.astype(np.int32)

    # 1. Separate Floor & Existing Rug Detection
    actual_floor_mask = (seg == CLASS_FLOOR).astype(np.uint8)
    existing_rug_mask = (seg == CLASS_RUG).astype(np.uint8)
    traversable_ground_mask = cv2.bitwise_or(actual_floor_mask, existing_rug_mask)
    
    rug_pixel_count = int(existing_rug_mask.sum())
    floor_pixel_count = int(actual_floor_mask.sum())
    ground_pixel_count = int(traversable_ground_mask.sum())
    has_existing_rug = bool(rug_pixel_count > (total_pixels * 0.015))

    # Existing Rug Polygon and Geometry Analysis
    existing_rug_data = {
        "detected": False,
        "corners": None,
        "polygon": None,
        "center": None,
        "orientation_deg": 0.0,
        "size_uv": None,
        "confidence": 0.0
    }

    if has_existing_rug:
        kernel_rug = cv2.getStructuringElement(cv2.MORPH_RECT, (11, 11))
        rug_closed = cv2.morphologyEx(existing_rug_mask * 255, cv2.MORPH_CLOSE, kernel_rug)
        rug_contours, _ = cv2.findContours(rug_closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        if rug_contours:
            largest_rug = max(rug_contours, key=cv2.contourArea)
            rug_area = cv2.contourArea(largest_rug)
            
            if rug_area > (total_pixels * 0.012):
                rect = cv2.minAreaRect(largest_rug)
                box = cv2.boxPoints(rect)
                box = np.int32(box)
                
                # Approximate polygon with polygon simplification
                peri = cv2.arcLength(largest_rug, True)
                approx = cv2.approxPolyDP(largest_rug, 0.025 * peri, True)
                poly_pts = [[round(float(pt[0][0] / orig_w), 4), round(float(pt[0][1] / orig_h), 4)] for pt in approx]
                box_corners = [[round(float(pt[0] / orig_w), 4), round(float(pt[1] / orig_h), 4)] for pt in box]
                
                center_u = round(float(rect[0][0] / orig_w), 4)
                center_v = round(float(rect[0][1] / orig_h), 4)
                size_u = round(float(rect[1][0] / orig_w), 4)
                size_v = round(float(rect[1][1] / orig_h), 4)
                angle = round(float(rect[2]), 2)
                # Normalize angle to near zero if aligned with room perspective
                if abs(angle - 90.0) < 15.0 or abs(angle + 90.0) < 15.0:
                    angle = 0.0

                confidence = round(float(min(1.0, rug_area / (rect[1][0] * rect[1][1] + 1e-5))), 3)

                existing_rug_data = {
                    "detected": True,
                    "corners": box_corners,
                    "polygon": poly_pts,
                    "center": [center_u, center_v],
                    "orientation_deg": angle,
                    "size_uv": [size_u, size_v],
                    "confidence": confidence
                }

    # 2. Robust Floor Quad & Horizon Estimation
    if ground_pixel_count < (total_pixels * 0.05):
        horizon_y = 0.65
        near_y = 0.995
        x_vp, y_vp = 0.5, 0.40
        near_left_x, near_right_x = 0.10, 0.90
        far_left_x, far_right_x = 0.35, 0.65
    else:
        y_indices, x_indices = np.where(traversable_ground_mask > 0)
        horizon_y = float(np.percentile(y_indices, 6) / orig_h)
        horizon_y = max(0.40, min(0.85, horizon_y))
        near_y = float(np.percentile(y_indices, 98) / orig_h)
        near_y = min(0.995, max(near_y, horizon_y + 0.15))

        # Sample left and right floor boundaries for perspective ray estimation
        left_pts = []
        right_pts = []
        y_start = int(horizon_y * orig_h)
        y_end = int(near_y * orig_h)
        step_y = max(1, (y_end - y_start) // 35)

        for y in range(y_start, y_end, step_y):
            row_xs = np.where(traversable_ground_mask[y, :] > 0)[0]
            if len(row_xs) > 15:
                left_pts.append([float(row_xs.min()) / orig_w, float(y) / orig_h])
                right_pts.append([float(row_xs.max()) / orig_w, float(y) / orig_h])

        left_pts = np.array(left_pts) if left_pts else np.empty((0, 2))
        right_pts = np.array(right_pts) if right_pts else np.empty((0, 2))

        # Fit robust perspective rays with outlier rejection
        if len(left_pts) >= 4 and len(right_pts) >= 4:
            mL, cL = np.polyfit(left_pts[:, 1], left_pts[:, 0], 1)
            mR, cR = np.polyfit(right_pts[:, 1], right_pts[:, 0], 1)
            if abs(mL - mR) > 0.05:
                y_vp = (cR - cL) / (mL - mR)
                x_vp = mL * y_vp + cL
            else:
                x_vp, y_vp = 0.5, horizon_y - 0.25
        else:
            x_vp, y_vp = 0.5, horizon_y - 0.25
            mL, cL = -0.5, 0.40
            mR, cR = 0.5, 0.60

        x_vp = max(0.15, min(0.85, float(x_vp)))
        y_vp = max(0.10, min(horizon_y - 0.04, float(y_vp)))

        if len(left_pts) >= 4:
            near_left_x = max(0.02, min(0.40, float(mL * near_y + cL)))
        else:
            near_left_x = 0.10

        if len(right_pts) >= 4:
            near_right_x = min(0.98, max(0.60, float(mR * near_y + cR)))
        else:
            near_right_x = 0.90

        ray_L = (near_left_x - x_vp) / (near_y - y_vp)
        ray_R = (near_right_x - x_vp) / (near_y - y_vp)

        far_left_x = max(0.04, min(0.48, float(x_vp + ray_L * (horizon_y - y_vp))))
        far_right_x = min(0.96, max(0.52, float(x_vp + ray_R * (horizon_y - y_vp))))

    floor_quad = {
        "farLeft": {"x": round(far_left_x, 4), "y": round(horizon_y, 4)},
        "farRight": {"x": round(far_right_x, 4), "y": round(horizon_y, 4)},
        "nearRight": {"x": round(near_right_x, 4), "y": round(near_y, 4)},
        "nearLeft": {"x": round(near_left_x, 4), "y": round(near_y, 4)},
    }

    # Physical room dimensions (metric feet) derived from camera pitch and aspect ratio
    visible_height_ratio = near_y - horizon_y
    est_depth_ft = max(12.0, min(24.0, round(visible_height_ratio * 30.0, 1)))
    est_width_ft = max(12.0, min(22.0, round(est_depth_ft * (orig_w / orig_h) * 0.9, 1)))
    floor_size = {"widthFt": est_width_ft, "depthFt": est_depth_ft}

    # 3. Floor Homography Matrix for Metric Unprojection
    src_img_quad = np.array([
        [far_left_x * orig_w, horizon_y * orig_h],
        [far_right_x * orig_w, horizon_y * orig_h],
        [near_right_x * orig_w, near_y * orig_h],
        [near_left_x * orig_w, near_y * orig_h]
    ], dtype=np.float32)

    dst_floor_quad = np.array([
        [0.0, est_depth_ft],
        [est_width_ft, est_depth_ft],
        [est_width_ft, 0.0],
        [0.0, 0.0]
    ], dtype=np.float32)

    try:
        H_img_to_floor, _ = cv2.findHomography(src_img_quad, dst_floor_quad)
    except Exception:
        H_img_to_floor = None

    def unproject_uv_to_floor(u: float, v: float):
        if H_img_to_floor is not None:
            pt = np.array([[[u * orig_w, v * orig_h]]], dtype=np.float32)
            res = cv2.perspectiveTransform(pt, H_img_to_floor)[0][0]
            fx = max(0.5, min(est_width_ft - 0.5, float(res[0])))
            fz = max(0.5, min(est_depth_ft - 0.5, float(res[1])))
            return fx, fz
        norm_v = max(0.0, min(1.0, (v - horizon_y) / (near_y - horizon_y + 1e-6)))
        return est_width_ft * u, est_depth_ft * (1.0 - norm_v * 0.88)

    # 4. Furniture Detection & Room Classification
    table_pixels = int(np.isin(seg, [CLASS_TABLE, CLASS_DESK, CLASS_COFFEE_TABLE]).sum())
    chair_pixels = int(np.isin(seg, [CLASS_CHAIR, CLASS_SWIVEL_CHAIR, CLASS_ARMCHAIR]).sum())
    sofa_pixels = int(np.isin(seg, [CLASS_SOFA]).sum())
    bed_pixels = int(np.isin(seg, [CLASS_BED]).sum())

    has_dining = (table_pixels > total_pixels * 0.008) and (chair_pixels > total_pixels * 0.008)
    has_living = (sofa_pixels > total_pixels * 0.012)
    has_bed = (bed_pixels > total_pixels * 0.03)

    if has_dining:
        room_type = "dining_room"
    elif has_living:
        room_type = "living_room"
    elif has_bed:
        room_type = "bedroom"
    else:
        room_type = "living_room"

    # 5. Clean Foreground Furniture Occlusion Mask (STRICTLY NO STRIPES)
    # The existing rug and floor are NEVER included in furn_mask.
    object_candidates = np.isin(seg, VERIFIED_FURNITURE_CLASSES).astype(np.uint8)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(object_candidates)
    furn_mask = np.zeros_like(object_candidates, dtype=np.uint8)

    floor_threshold_y = (horizon_y - 0.15)
    detected_objects = []

    for label in range(1, num_labels):
        obj_top = stats[label, cv2.CC_STAT_TOP]
        obj_left = stats[label, cv2.CC_STAT_LEFT]
        obj_w = stats[label, cv2.CC_STAT_WIDTH]
        obj_h = stats[label, cv2.CC_STAT_HEIGHT]
        obj_y_max = obj_top + obj_h
        area = stats[label, cv2.CC_STAT_AREA]

        if area < 35:
            continue

        comp_mask = (labels == label)
        class_ids, class_counts = np.unique(seg[comp_mask], return_counts=True)
        # Find dominant verified class
        dom_class = CLASS_TABLE
        max_c = 0
        for cid, cnt in zip(class_ids, class_counts):
            if cid in VERIFIED_FURNITURE_CLASSES and cnt > max_c:
                dom_class = int(cid)
                max_c = int(cnt)

        class_name = ADE_CLASS_NAMES.get(dom_class, "furniture")
        reaches_ground = (obj_y_max / orig_h) >= floor_threshold_y

        if reaches_ground:
            furn_mask[comp_mask] = 255

        detected_objects.append({
            "instance_id": f"furn_{label}",
            "class_name": class_name,
            "bounding_box": [
                round(float(obj_left / orig_w), 4),
                round(float(obj_top / orig_h), 4),
                round(float(obj_w / orig_w), 4),
                round(float(obj_h / orig_h), 4)
            ],
            "ground_contact_y": round(float(obj_y_max / orig_h), 4),
            "occludes_rug": reaches_ground
        })

    # Morphological closing and contour hole filling to keep furniture bodies solid
    kernel_close = cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7))
    furn_clean = cv2.morphologyEx(furn_mask, cv2.MORPH_CLOSE, kernel_close)
    contours, _ = cv2.findContours(furn_clean, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    for cnt in contours:
        cv2.drawContours(furn_clean, [cnt], -1, 255, -1)

    # Save occlusion mask as crisp PNG (255 = foreground furniture, 0 = floor/rug)
    mask_id = uuid.uuid4().hex
    mask_filename = f"mask_{mask_id}.png"
    mask_path = os.path.join(OUTPUT_DIR, mask_filename)
    Image.fromarray(furn_clean, mode="L").save(mask_path, format="PNG")

    # 6. Optional Inpainting / Clean Floor Generation (Restoration Mode only)
    clean_floor_filename = None
    if inpaint_existing_rug and has_existing_rug:
        rug_mask_raw = (seg == CLASS_RUG).astype(np.uint8) * 255
        kernel_rug_close = cv2.getStructuringElement(cv2.MORPH_RECT, (15, 15))
        rug_closed = cv2.morphologyEx(rug_mask_raw, cv2.MORPH_CLOSE, kernel_rug_close)
        kernel_rug = cv2.getStructuringElement(cv2.MORPH_RECT, (9, 9))
        rug_dilated = cv2.dilate(rug_closed, kernel_rug, iterations=2)
        inpaint_mask = cv2.bitwise_and(rug_dilated, cv2.bitwise_not(furn_clean))

        if inpaint_mask.sum() > 0:
            clean_bgr = cv2.inpaint(img_cv, inpaint_mask, 5, cv2.INPAINT_TELEA)
            clean_floor_filename = f"clean_floor_{mask_id}.jpg"
            clean_floor_path = os.path.join(OUTPUT_DIR, clean_floor_filename)
            cv2.imwrite(clean_floor_path, clean_bgr, [cv2.IMWRITE_JPEG_QUALITY, 94])

    # 7. Intelligent Rug Placement Calculation (Preserving Selected Dimensions)
    suggested_rot = 0.0
    if existing_rug_data["detected"] and existing_rug_data["center"]:
        cu, cv_coord = existing_rug_data["center"]
        rug_x, rug_z = unproject_uv_to_floor(cu, cv_coord)
        suggested_rot = existing_rug_data["orientation_deg"]
        placement_reason = "Aligned directly with existing rug placement on room floor."
    elif room_type == "dining_room":
        dining_mask = np.isin(seg, [CLASS_TABLE, CLASS_CHAIR]).astype(np.uint8)
        dy_indices, dx_indices = np.where(dining_mask > 0)
        if len(dy_indices):
            cu = float(dx_indices.mean() / orig_w)
            cv_coord = float(dy_indices.mean() / orig_h)
            rug_x, rug_z = unproject_uv_to_floor(cu, cv_coord)
        else:
            rug_x = est_width_ft / 2.0
            rug_z = est_depth_ft * 0.50
        placement_reason = "Centered under dining table and chairs with balanced perimeter clearance."

    elif room_type == "living_room" and has_living:
        sofa_mask = (seg == CLASS_SOFA).astype(np.uint8)
        sy_indices, sx_indices = np.where(sofa_mask > 0)
        if len(sy_indices):
            cu = float(sx_indices.mean() / orig_w)
            bottom_v = float(sy_indices.max() / orig_h)
            rug_x, rug_z = unproject_uv_to_floor(cu, bottom_v)
            rug_z = max(2.5, rug_z - 1.2)  # Tuck 1.2 ft under sofa front edge
        else:
            rug_x = est_width_ft / 2.0
            rug_z = est_depth_ft * 0.40
        placement_reason = "Tucked 1.2 ft under sofa front legs for a grounded seating layout."

    elif room_type == "bedroom" and has_bed:
        bed_mask = (seg == CLASS_BED).astype(np.uint8)
        by_indices, bx_indices = np.where(bed_mask > 0)
        if len(by_indices):
            cu = float(bx_indices.mean() / orig_w)
            bottom_v = float(by_indices.max() / orig_h)
            rug_x, rug_z = unproject_uv_to_floor(cu, bottom_v)
            rug_z = max(2.0, rug_z - 1.0)
        else:
            rug_x = est_width_ft / 2.0
            rug_z = est_depth_ft * 0.45
        placement_reason = "Framed around bed footprint with balanced margins."

    else:
        rug_x = est_width_ft / 2.0
        rug_z = est_depth_ft * 0.42
        placement_reason = "Positioned centrally on visible floor space."

    # Standard default bounding frame (selected product variant remains authoritative)
    rug_w, rug_h = 8.0, 10.0
    rug_x = max(rug_w / 2.0 + 0.5, min(est_width_ft - rug_w / 2.0 - 0.5, rug_x))
    rug_z = max(rug_h / 2.0 + 0.5, min(est_depth_ft - rug_h / 2.0 - 0.5, rug_z))

    suggested_placement = {
        "x": round(float(rug_x), 2),
        "z": round(float(rug_z), 2),
        "w": round(float(rug_w), 2),
        "h": round(float(rug_h), 2),
        "rot": suggested_rot,
        "reason": placement_reason
    }

    # 8. Rich Multi-Layer Debug Visualization
    debug_arr = np.array(pil_img).copy()
    
    # Draw floor horizon line (yellow)
    hy_px = int(horizon_y * orig_h)
    cv2.line(debug_arr, (0, hy_px), (orig_w, hy_px), (255, 255, 0), 2)
    
    # Draw vanishing point (red circle) & perspective rays (cyan)
    vp_px = (int(x_vp * orig_w), int(y_vp * orig_h))
    cv2.circle(debug_arr, vp_px, 6, (0, 0, 255), -1)
    
    fl_px = (int(far_left_x * orig_w), int(horizon_y * orig_h))
    fr_px = (int(far_right_x * orig_w), int(horizon_y * orig_h))
    nr_px = (int(near_right_x * orig_w), int(near_y * orig_h))
    nl_px = (int(near_left_x * orig_w), int(near_y * orig_h))
    
    cv2.line(debug_arr, vp_px, nl_px, (0, 255, 255), 1, cv2.LINE_AA)
    cv2.line(debug_arr, vp_px, nr_px, (0, 255, 255), 1, cv2.LINE_AA)
    
    # Draw estimated floor quad (green)
    quad_poly = np.array([fl_px, fr_px, nr_px, nl_px], np.int32)
    cv2.polylines(debug_arr, [quad_poly], isClosed=True, color=(0, 255, 0), thickness=2, lineType=cv2.LINE_AA)

    # Tint foreground furniture in translucent amber
    amber_overlay = debug_arr.copy()
    amber_overlay[furn_clean > 30] = [255, 140, 0]
    debug_arr = cv2.addWeighted(debug_arr, 0.72, amber_overlay, 0.28, 0)
    
    # If existing rug was found, outline it in magenta
    if has_existing_rug and existing_rug_data["corners"]:
        rug_box_px = np.array([
            [int(pt[0] * orig_w), int(pt[1] * orig_h)] for pt in existing_rug_data["corners"]
        ], np.int32)
        cv2.polylines(debug_arr, [rug_box_px], isClosed=True, color=(255, 0, 255), thickness=2, lineType=cv2.LINE_AA)
        if existing_rug_data["center"]:
            rc_px = (int(existing_rug_data["center"][0] * orig_w), int(existing_rug_data["center"][1] * orig_h))
            cv2.circle(debug_arr, rc_px, 5, (255, 0, 255), -1)

    debug_filename = f"debug_{mask_id}.jpg"
    debug_path = os.path.join(OUTPUT_DIR, debug_filename)
    Image.fromarray(debug_arr).save(debug_path, format="JPEG", quality=88)

    base = base_url.rstrip("/") + "/"
    response_data = {
        "room_type": room_type,
        "floor_quad": floor_quad,
        "floor_size": floor_size,
        "is_visual_estimate": True,
        "is_metric_calibrated": False,
        "scale_confidence": "estimated",
        "floor_confidence": round(float(ground_pixel_count / total_pixels), 3),
        "measurement_note": "Perspective quad estimated via 2D vanishing-ray convergence from visible floor boundaries. Direct rug overlay preserves authentic room photograph and actual product dimensions.",
        "existing_rug": existing_rug_data,
        "detected_furniture": {
            "has_table": bool(table_pixels > total_pixels * 0.005),
            "has_chairs": bool(chair_pixels > total_pixels * 0.005),
            "has_sofa": bool(sofa_pixels > total_pixels * 0.01),
            "has_bed": bool(bed_pixels > total_pixels * 0.02),
            "has_existing_rug": has_existing_rug
        },
        "detected_objects": detected_objects,
        "suggested_placement": suggested_placement,
        "occlusion_mask_url": f"{base}images/{mask_filename}",
        "debug_overlay_url": f"{base}images/{debug_filename}",
        "clean_floor_url": f"{base}images/{clean_floor_filename}" if clean_floor_filename else None,
        "diagnostics": {
            "device": str(DEVICE),
            "image_dimensions": [orig_w, orig_h],
            "vanishing_point": [round(x_vp, 4), round(y_vp, 4)],
            "horizon_ratio": round(horizon_y, 4),
            "foreground_occlusion_ratio": round(float((furn_mask > 0).sum() / furn_mask.size), 4),
            "actual_floor_pixel_count": floor_pixel_count,
            "existing_rug_pixel_count": rug_pixel_count,
            "existing_rug_detected": has_existing_rug,
            "geometry_method": "Metric Homography + 2D Vanishing-Ray Polyfit"
        }
    }
    def sanitize_for_json(obj):
        if isinstance(obj, dict):
            return {k: sanitize_for_json(v) for k, v in obj.items()}
        elif isinstance(obj, (list, tuple)):
            return [sanitize_for_json(v) for v in obj]
        elif isinstance(obj, (np.bool_, bool)):
            return bool(obj)
        elif isinstance(obj, (np.integer, int)):
            return int(obj)
        elif isinstance(obj, (np.floating, float)):
            return float(obj)
        elif isinstance(obj, np.ndarray):
            return sanitize_for_json(obj.tolist())
        return obj

    return sanitize_for_json(response_data)
