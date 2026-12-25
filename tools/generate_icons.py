#!/usr/bin/env python3
"""つきしるべのアプリアイコンPNGを生成する。

使い方（このフォルダの1つ上＝プロジェクト直下で）:
    pip install Pillow
    python3 tools/generate_icons.py

生成物:
    icons/icon-192.png          192x192（通常）
    icons/icon-512.png          512x512（通常）
    icons/icon-maskable-512.png 512x512（maskable、絵柄は中央80%の安全圏内）
    icons/apple-touch-icon.png  180x180（iPhoneホーム画面用）

デザイン: 深い紺色の夜空に金色の三日月と星。1024pxで描いて縮小し、
縁をなめらかにしている。
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 1024  # 描画キャンバス（あとで各サイズへ縮小）

NAVY_TOP = (13, 34, 74)      # #0d224a
NAVY_BOTTOM = (4, 13, 31)    # #040d1f
GOLD = (232, 196, 118)       # #e8c476
GOLD_BRIGHT = (246, 220, 154)  # #f6dc9a
CREAM = (255, 243, 214)      # #fff3d6


def vertical_gradient(size, top, bottom):
    img = Image.new("RGB", (1, size))
    for y in range(size):
        t = y / (size - 1)
        img.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return img.resize((size, size))


def sparkle(draw, cx, cy, r, fill):
    """4方向に尖った星（きらめき）を描く。"""
    w = r * 0.22
    pts = [(cx, cy - r), (cx + w, cy - w), (cx + r, cy), (cx + w, cy + w),
           (cx, cy + r), (cx - w, cy + w), (cx - r, cy), (cx - w, cy - w)]
    draw.polygon(pts, fill=fill)


def render(scale_content=1.0):
    """scale_content<1 で絵柄を中央に寄せる（maskableの安全圏用）。"""
    img = vertical_gradient(S, NAVY_TOP, NAVY_BOTTOM).convert("RGBA")
    cx = cy = S / 2

    def p(x, y):
        return (cx + (x - cx) * scale_content, cy + (y - cy) * scale_content)

    def r(v):
        return v * scale_content

    # 星空（固定シードで毎回同じ配置）
    stars = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stars)
    rnd = random.Random(20261225)
    for _ in range(90):
        x, y = rnd.uniform(0, S), rnd.uniform(0, S)
        rad = rnd.uniform(1.6, 4.6)
        alpha = rnd.randint(70, 220)
        color = GOLD_BRIGHT if rnd.random() < 0.3 else (255, 255, 255)
        sd.ellipse([x - rad, y - rad, x + rad, y + rad], fill=color + (alpha,))
    img.alpha_composite(stars)

    # 三日月: 金色の円から、ずらした円を引いたマスクで作る
    moon_r = r(330)
    mx, my = p(470, 512)
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([mx - moon_r, my - moon_r, mx + moon_r, my + moon_r], fill=255)
    cut_r = r(292)
    kx, ky = p(612, 430)
    md.ellipse([kx - cut_r, ky - cut_r, kx + cut_r, ky + cut_r], fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(2))

    # 月の金色グラデーション
    gold_img = vertical_gradient(S, GOLD_BRIGHT, GOLD).convert("RGBA")
    # ほのかな発光
    glow = Image.new("RGBA", (S, S), GOLD + (0,))
    glow.putalpha(mask.point(lambda a: int(a * 0.55)))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(46)))
    img.paste(gold_img, (0, 0), mask)

    # きらめき星
    d = ImageDraw.Draw(img)
    sx, sy = p(712, 648)
    sparkle(d, sx, sy, r(88), CREAM)
    sx2, sy2 = p(742, 300)
    sparkle(d, sx2, sy2, r(44), GOLD_BRIGHT)
    sx3, sy3 = p(196, 196)
    sparkle(d, sx3, sy3, r(36), (255, 255, 255))

    return img.convert("RGB")


def save(img, rel_path, size):
    out = os.path.join(BASE, rel_path)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    img.resize((size, size), Image.LANCZOS).save(out, "PNG")
    print("wrote", rel_path, f"{size}x{size}")


if __name__ == "__main__":
    normal = render(1.0)
    save(normal, "icons/icon-192.png", 192)
    save(normal, "icons/icon-512.png", 512)
    save(normal, "icons/apple-touch-icon.png", 180)
    maskable = render(0.78)  # 絵柄を中央の安全圏（直径80%）に収める
    save(maskable, "icons/icon-maskable-512.png", 512)
