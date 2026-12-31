"""Makes the start screen's two backgrounds from ONE upright picture.

  python3 scripts/title-bg.py <picture> [<landscape picture>]

-> public/menu/title-portrait.webp (phones upright) and title-wide.webp
(landscape / PC). Without a landscape picture the wide one is the upright
picture on the right, running out into its own sky and road colours on the left
(where the logo and buttons are).
"""
import os, sys
from PIL import Image, ImageOps

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public/menu")
im = Image.open(sys.argv[1]).convert("RGB")
p = im if im.height <= 1700 else im.resize((round(im.width * 1700 / im.height), 1700), Image.LANCZOS)
p.save(os.path.join(out, "title-portrait.webp"), quality=84, method=6)
W, H = 1920, 1080
if len(sys.argv) > 2:
    w = ImageOps.fit(Image.open(sys.argv[2]).convert("RGB"), (W, H), Image.LANCZOS)
else:
    s = im.resize((1240, round(im.height * 1240 / im.width)), Image.LANCZOS)
    top = round((s.height - H) * 0.66)
    s = s.crop((0, top, s.width, top + H))
    tone = lambda box: im.crop([round(v * k) for v, k in zip(box, (im.width, im.height) * 2)]).resize((1, 1), Image.BOX)
    w = Image.new("RGB", (1, 3))
    for i, c in enumerate((tone((0.2, 0, 1, 0.1)), tone((0.3, 0.2, 0.5, 0.3)), tone((0, 0.7, 0.3, 0.8)))):
        w.paste(c, (0, i))
    w = w.resize((W, H), Image.BICUBIC)
    m = Image.linear_gradient("L").rotate(90).resize((420, H))
    mask = Image.new("L", s.size, 255)
    mask.paste(m, (0, 0))
    w.paste(s, (W - s.width, 0), mask)
w.save(os.path.join(out, "title-wide.webp"), quality=82, method=6)
