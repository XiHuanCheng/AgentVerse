"""Deterministic poster layout. Inputs select a bundled product, never a file or URL."""
from __future__ import annotations

from functools import lru_cache
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

ASSETS = Path(__file__).resolve().parents[2] / "apps/web/public/marketing"
PRODUCTS = {
    "rug": "Cloud pile rug", "bath": "Ribbed bath mat", "oak": "Fluted oak side table",
    "entry": "Arch doormat", "sofa": "Cloud sofa", "pillow": "Caramel cushion",
    "night": "Walnut nightstand", "runner": "Checked kitchen runner", "chair": "Moss armchair",
    "jute": "Braided jute rug", "vase": "Clay vase", "throw": "Fringed knit throw",
}
PALETTES = {
    "warm": ("#fff4e8", "#482b21", "#995337"),
    "natural": ("#f1f1e5", "#21392c", "#596948"),
    "minimal": ("#f5f6f8", "#172c3f", "#455c72"),
}
FONTS = {
    "serif": ("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "georgia.ttf"),
    "sans": ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "arial.ttf"),
    "cjk": ("/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", "YuGothM.ttc", "msyh.ttc"),
    "thai": ("/usr/share/fonts/truetype/tlwg/Loma.ttf", "tahoma.ttf"),
}


class InvalidDraft(ValueError):
    pass


@lru_cache(maxsize=64)
def font(face: str, size: int) -> ImageFont.FreeTypeFont:
    for candidate in FONTS[face]:
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    raise RuntimeError(f"No {face} font available")


def face_for(text: str, default: str) -> str:
    if any("\u0e00" <= char <= "\u0e7f" for char in text):
        return "thai"
    if any("\u3000" <= char <= "\u9fff" for char in text):
        return "cjk"
    return default


def fit(text: str, size: int, width: int, face: str) -> tuple[str, ImageFont.FreeTypeFont]:
    face = face_for(text, face)
    for pt in range(size, 29, -4):
        selected = font(face, pt)
        if selected.getlength(text) <= width:
            return text, selected
    while text and selected.getlength(text + "…") > width:
        text = text[:-1]
    return text.rstrip() + "…", selected


def split_copy(text: str, body_font: ImageFont.FreeTypeFont, width: int) -> tuple[str, str]:
    if body_font.getlength(text) <= width:
        return text, ""
    # Japanese and Thai marketing copy can contain no word separators.
    cut = len(text)
    while cut and body_font.getlength(text[:cut]) > width:
        cut -= 1
    space = text.rfind(" ", 0, cut + 1)
    if space > cut // 2:
        cut = space
    return text[:cut].rstrip(), text[cut:].lstrip()


def render_poster(draft: dict) -> bytes:
    product = draft["productId"]
    if product not in PRODUCTS:
        raise InvalidDraft("Unknown catalog product")
    language = draft.get("language", "en")
    if language not in {"en", "ja", "vi", "th"}:
        raise InvalidDraft("Unsupported language")
    background, ink, accent = PALETTES.get(draft.get("style"), PALETTES["warm"])
    # The marketing UI supplies the localized title and description together.
    # A direct caller can supply a caption or just an English catalog item.
    caption = " ".join((draft.get("copyText") or draft.get("sellingPoint") or "").split())[:240]
    title = PRODUCTS[product]
    if " — " in caption:
        title, caption = caption.split(" — ", 1)
    channel = " ".join(draft.get("channel", "").split())[:28]
    label = "REDNOTE" if channel == "小红书" else channel.upper()
    card = Image.new("RGB", (1080, 1350), background)
    with Image.open(ASSETS / f"{product}.webp") as source:
        card.paste(ImageOps.fit(source.convert("RGB"), (1080, 940), Image.Resampling.LANCZOS))
    draw = ImageDraw.Draw(card)
    draw.text((62, 994), "H O M E    /    C O L L E C T I O N", fill=accent, font=font("sans", 23), anchor="lm")
    label, label_font = fit(label, 30, 450, "sans")
    draw.text((1018, 994), label, fill=accent, font=label_font, anchor="rm")
    draw.line((62, 1035, 1018, 1035), fill=accent, width=2)
    title, heading = fit(title, 94, 952, "serif")
    draw.text((59, 1120), title, fill=ink, font=heading, anchor="lm")
    body = font(face_for(caption, "sans"), 38)
    first, second = split_copy(caption, body, 952)
    draw.text((62, 1227), first, fill=ink, font=body, anchor="lm")
    if second:
        second, body = fit(second, 38, 952, "sans")
        draw.text((62, 1283), second, fill=ink, font=body, anchor="lm")
    output = BytesIO()
    card.save(output, format="JPEG", quality=92, optimize=True)
    if output.tell() >= 2 * 1024 * 1024:
        raise InvalidDraft("Poster exceeds 2 MiB")
    return output.getvalue()
