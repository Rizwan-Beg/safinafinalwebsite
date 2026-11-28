"""
High-Resolution Matting using BiRefNet_HR-matting (ZhengPeng7/BiRefNet_HR-matting)
Author: Senior Computer Vision & Graphics Engineer
"""

import os
import torch
import torch.nn.functional as F
from transformers import AutoModelForImageSegmentation
from torchvision import transforms
from PIL import Image
import numpy as np

class BiRefNetMattingEngine:
    """
    High-resolution neural matting inference engine powered by BiRefNet_HR-matting.
    Caches model weights and provides sub-pixel continuous alpha predictions.
    Includes metal command buffer synchronization for Apple Silicon MPS.
    """
    _instance = None
    _model = None
    _device = None

    def __init__(self, device: str = None):
        if device is None:
            if torch.backends.mps.is_available():
                self.device = "mps"
            elif torch.cuda.is_available():
                self.device = "cuda"
            else:
                self.device = "cpu"
        else:
            self.device = device

        self.transform = transforms.Compose([
            transforms.Resize((1024, 1024)),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
        ])
        self._load_model()

    def _load_model(self):
        if BiRefNetMattingEngine._model is None:
            print(f"[BiRefNetMattingEngine] Loading ZhengPeng7/BiRefNet_HR-matting on {self.device}...")
            model = AutoModelForImageSegmentation.from_pretrained(
                "ZhengPeng7/BiRefNet_HR-matting",
                trust_remote_code=True
            )
            model.to(self.device)
            model.eval()
            BiRefNetMattingEngine._model = model
            BiRefNetMattingEngine._device = self.device
        else:
            self.device = BiRefNetMattingEngine._device

        self.model = BiRefNetMattingEngine._model

    def predict_alpha(self, pil_image: Image.Image) -> np.ndarray:
        """
        Runs high-resolution neural matting on a PIL image.
        Returns continuous float32 alpha matte [0.0, 1.0] at the original image resolution.
        """
        orig_w, orig_h = pil_image.size
        rgb_img = pil_image.convert("RGB")

        inp_tensor = self.transform(rgb_img).unsqueeze(0).to(self.device)

        with torch.no_grad():
            preds = self.model(inp_tensor)
            if isinstance(preds, (list, tuple)):
                pred = preds[-1].sigmoid()
            else:
                pred = preds.sigmoid()

            # Bilinear upsample back to original image dimensions with anti-aliased sub-pixel accuracy
            pred_orig = F.interpolate(
                pred,
                size=(orig_h, orig_w),
                mode="bilinear",
                align_corners=False
            )
            alpha = pred_orig[0, 0].cpu().numpy().astype(np.float32)

        # Clear MPS memory and synchronize to avoid buffer stalls across sequential calls
        if self.device == "mps":
            torch.mps.synchronize()
            torch.mps.empty_cache()
        elif self.device == "cuda":
            torch.cuda.synchronize()
            torch.cuda.empty_cache()

        alpha = np.clip(alpha, 0.0, 1.0)
        return alpha
