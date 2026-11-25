"""Chuẩn bị ảnh cho model đọc ảnh: chỉ xử lý trong bộ nhớ, không ghi đĩa, không log nội dung."""

from __future__ import annotations

import base64
import binascii
import io

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_SIDE = 1280
JPEG_QUALITY = 85
# Chặn "bom giải nén": ảnh khai báo kích thước khổng lồ
Image.MAX_IMAGE_PIXELS = 40_000_000


class BadImage(ValueError):
    """Base64 hỏng hoặc không phải ảnh."""


def _decode(image_b64: str) -> bytes:
    data = image_b64.strip()
    if data.startswith("data:"):
        # "data:image/png;base64,...."
        data = data.split(",", 1)[-1]
    try:
        return base64.b64decode(data, validate=False)
    except (binascii.Error, ValueError) as exc:
        raise BadImage("invalid base64") from exc


def prepare_image(image_b64: str) -> str:
    """Trả về data URL JPEG, cạnh dài ≤ 1280px, đã xoay theo EXIF và bỏ metadata."""
    raw = _decode(image_b64)
    try:
        with Image.open(io.BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.thumbnail((MAX_SIDE, MAX_SIDE))
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=JPEG_QUALITY, optimize=True)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise BadImage("not an image") from exc
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
