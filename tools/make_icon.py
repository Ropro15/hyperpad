"""Render the HyperPad app icon (PNG + multi-size ICO)."""

from PIL import Image, ImageDraw, ImageFilter
import os

S = 1024
TOP = (34, 211, 238)
BOTTOM = (168, 85, 247)
INK = (7, 9, 16)
ACCENT = (34, 211, 238)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return mask


# gradient backdrop
bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(bg)
for y in range(S):
    d.line([(0, y), (S, y)], fill=lerp(TOP, BOTTOM, y / (S - 1)) + (255,))

# diagonal sheen
sheen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
sd = ImageDraw.Draw(sheen)
sd.polygon([(0, 0), (S * 0.62, 0), (0, S * 0.78)], fill=(255, 255, 255, 40))
bg = Image.alpha_composite(bg, sheen.filter(ImageFilter.GaussianBlur(30)))

mask = rounded_mask(S, 220)
bg.putalpha(mask)

# controller silhouette
pad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
pd = ImageDraw.Draw(pad)

# glow under the pad
glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.rounded_rectangle([196, 330, 828, 700], radius=190, fill=(5, 8, 14, 235))
gd.ellipse([170, 560, 470, 800], fill=(5, 8, 14, 235))
gd.ellipse([554, 560, 854, 800], fill=(5, 8, 14, 235))
glow = glow.filter(ImageFilter.GaussianBlur(40))

halo = Image.new("RGBA", (S, S), (0, 0, 0, 0))
hd = ImageDraw.Draw(halo)
hd.rounded_rectangle([150, 300, 874, 760], radius=220, outline=(34, 211, 238, 160), width=18)
halo = halo.filter(ImageFilter.GaussianBlur(28))

pd.rounded_rectangle([196, 330, 828, 700], radius=190, fill=INK + (255,), outline=(255, 255, 255, 58), width=7)
pd.ellipse([170, 560, 470, 800], fill=INK + (255,), outline=(255, 255, 255, 58), width=7)
pd.ellipse([554, 560, 854, 800], fill=INK + (255,), outline=(255, 255, 255, 58), width=7)

# shoulders
pd.rounded_rectangle([238, 262, 432, 336], radius=34, fill=(20, 26, 40, 255), outline=(255, 255, 255, 46), width=5)
pd.rounded_rectangle([592, 262, 786, 336], radius=34, fill=(20, 26, 40, 255), outline=(255, 255, 255, 46), width=5)

# left stick
pd.ellipse([292, 400, 448, 556], fill=(9, 12, 20, 255), outline=(34, 211, 238, 235), width=9)
pd.ellipse([326, 434, 414, 522], fill=(24, 31, 47, 255), outline=(255, 255, 255, 55), width=4)
pd.ellipse([354, 462, 386, 494], fill=(34, 211, 238, 255))

# right stick
pd.ellipse([592, 528, 732, 668], fill=(9, 12, 20, 255), outline=(168, 85, 247, 235), width=9)
pd.ellipse([623, 559, 701, 637], fill=(24, 31, 47, 255), outline=(255, 255, 255, 55), width=4)
pd.ellipse([648, 584, 676, 612], fill=(168, 85, 247, 255))

# dpad
for box in ([340, 560, 408, 628], [340, 632, 408, 700], [304, 596, 372, 664], [376, 596, 444, 664]):
    pd.rounded_rectangle(box, radius=16, fill=(26, 33, 50, 255), outline=(255, 255, 255, 42), width=4)

# face buttons
for cx, cy, col in ((694, 404, (52, 211, 153)), (752, 462, (251, 113, 133)), (694, 520, (34, 211, 238)), (636, 462, (168, 85, 247))):
    pd.ellipse([cx - 33, cy - 33, cx + 33, cy + 33], fill=(18, 23, 36, 255), outline=col + (255,), width=7)
    pd.ellipse([cx - 13, cy - 13, cx + 13, cy + 13], fill=col + (255,))

# centre guide
pd.ellipse([474, 372, 550, 448], fill=(18, 23, 36, 255), outline=(255, 255, 255, 60), width=5)
pd.ellipse([498, 396, 526, 424], fill=(230, 240, 255, 190))

icon = Image.alpha_composite(bg, glow)
icon = Image.alpha_composite(icon, halo)
icon = Image.alpha_composite(icon, pad)

# subtle top highlight
highlight = Image.new("RGBA", (S, S), (0, 0, 0, 0))
hdd = ImageDraw.Draw(highlight)
hdd.rounded_rectangle([24, 24, 1000, 500], radius=200, fill=(255, 255, 255, 26))
highlight = highlight.filter(ImageFilter.GaussianBlur(26))
highlight.putalpha(Image.composite(highlight.split()[3], Image.new("L", (S, S), 0), mask))
icon = Image.alpha_composite(icon, highlight)

out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "build")
os.makedirs(out_dir, exist_ok=True)

png_path = os.path.join(out_dir, "icon.png")
icon.save(png_path, "PNG")

ico_path = os.path.join(out_dir, "icon.ico")
icon.save(ico_path, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

print("wrote", png_path)
print("wrote", ico_path)
