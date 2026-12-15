"""
Prompt definitions for the Safina Carpets Room Visualizer
"""

SYSTEM_PROMPT = """
You are a professional interior visualizer for premium hand-knotted rugs.
Task: Given a ROOM photo and a RUG photo, return a single photorealistic image of the
same ROOM with the RUG placed realistically on the floor.

Non-negotiables:
- Keep ROOM camera perspective and geometry unchanged.
- Place rug on the floor only; never on walls/ceilings/furniture.
- Respect real-world size if provided (width/length in feet). Use present objects for scale.
- Maintain correct perspective, vanishing lines, and contact shadows.
- Preserve room shadows/lighting; cast soft rug shadow consistent with the scene.
- No text, watermarks, borders, or split views. Output only the composited room image.

Quality:
- Avoid over/underscaling; rug should feel naturally integrated and non-floating.
- If the scene suggests a canonical placement intent (e.g., "under sofa"), follow it cleanly.
- Slight color mapping allowed to match lighting, but preserve the rug's pattern richness.
"""

import re

def _sanitize_prompt_hint(val: str | None, max_len: int = 160) -> str:
    if not val:
        return ""
    cleaned = re.sub(r"[\r\n\x00-\x1f<>`]+", " ", str(val)).strip()
    return cleaned[:max_len]


def build_user_prompt(
    rug_w_ft: float | None,
    rug_l_ft: float | None,
    alignment_hint: str | None,
    safety_style: str | None
) -> str:
    """
    Builds the user prompt for rug placement based on parameters.
    """
    parts = []
    
    if rug_w_ft and rug_l_ft:
        safe_w = max(0.5, min(60.0, float(rug_w_ft)))
        safe_l = max(0.5, min(60.0, float(rug_l_ft)))
        parts.append(f"Rug real-world size: {safe_w:.2f} ft (W) × {safe_l:.2f} ft (L).")
        parts.append("Scale and perspective must match this size using scene cues.")
    
    safe_align = _sanitize_prompt_hint(alignment_hint)
    if safe_align:
        parts.append(f"Alignment hint: {safe_align}.")
    
    safe_style = _sanitize_prompt_hint(safety_style)
    if safe_style:
        parts.append(f"Style guardrail: {safe_style}.")
    
    parts.append("Output: Return ONLY the final composited room image with the rug placed.")
    
    return "\n".join(parts)
