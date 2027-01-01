"""Builds the title logo CRASH & DASH -> public/menu/logo.svg (offline).

  python3 scripts/logo.py <LilitaOne-Regular.ttf>     (only its "&" is used)

Own lettering: heavy slanted block letters, yellow to orange, red "&",
a black slab behind them, a white outer edge and worn paint.
"""
import os, random, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

# Letters on a 100 high grid: (width, outline + holes).
L = {
    "C": (100, "M20 0H102V32H42L38 36V64L42 68H98V100H20L0 80V20Z"),
    "R": (106, "M0 0H84L104 18V48L88 64L108 100H68L52 68H38V100H0ZM38 28V42H62L66 38V32L62 28Z"),
    "A": (112, "M32 0H82L114 100H75L70 83H43L38 100H-2ZM56 30L49 58H65L58 30Z"),
    "S": (100, "M20 0H102V30H42L38 33L42 36H84L102 52V82L84 100H-2V70H60L64 67L60 64H18L0 48V18Z"),
    "H": (108, "M0 0H38V33H68V0H106V100H68V66H38V100H0Z"),
    "D": (106, "M0 0H82L104 22V78L82 100H0ZM38 30V70H60L66 64V36L60 30Z"),
}
f = TTFont(sys.argv[1])
gs, g = f.getGlyphSet(), f.getBestCmap()[ord("&")]


def word(w, x, gap=5):
    out = []
    for ch in w:
        out.append(f'<path transform="translate({x} 0)" d="{L[ch][1]}"/>')
        x += L[ch][0] + gap
    return "".join(out), x


R = random.Random(12)
crash, w1 = word("CRASH", 0)
dash, w2 = word("DASH", 128)
pen = SVGPathPen(gs, lambda v: f"{v:.0f}")
k = 122 / f["OS/2"].sCapHeight
gs[g].draw(TransformPen(pen, (k * 1.08, 0, 0, -k, 0, 112)))
amp = pen.getCommands()


# Worn paint: chips along the lower edges, scratches, specks.
def chips(w, n):
    d = ""
    for _ in range(n):
        x, y = R.uniform(-4, w), 100 - abs(R.gauss(0, 26))
        r = R.uniform(0.8, 3.6) * (1 if y > 78 else 0.55)
        pts = [(x + r * R.uniform(0.6, 2.2) * a, y + r * R.uniform(0.5, 1.2) * b) for a, b in ((-1, -0.3), (-0.2, -1), (1, -0.4), (0.7, 0.7), (-0.5, 1))]
        d += "M" + "L".join(f"{a:.1f} {b:.1f}" for a, b in pts) + "Z"
    for _ in range(n // 7):
        x, y, l = R.uniform(0, w), R.uniform(8, 92), R.uniform(12, 44)
        d += f"M{x:.1f} {y:.1f}l{l:.1f} {-l * .16:.1f}l{-l * .4:.1f} {l * .16 + 1.6:.1f}z"
    return d


both = f'<g>{crash}</g><g transform="translate(34 122)">{dash}<path transform="translate(-6 -4)" d="{amp}"/></g>'
slab = f'<path stroke="none" d="M150 236H{w2 + 30}l-30 24H290zM240 90h60v50h-60z"/>'
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="36 -10 700 392" role="img" aria-label="CRASH &amp; DASH">
<defs><linearGradient id="y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe533"/><stop offset=".5" stop-color="#ffc60c"/><stop offset="1" stop-color="#ff9408"/></linearGradient><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a38"/><stop offset="1" stop-color="#e01f14"/></linearGradient></defs>
<g transform="translate(118 116) rotate(-6) skewX(-14) scale(1.02)" stroke-linejoin="round">
<g fill="#fff" stroke="#fff" stroke-width="46"><g transform="translate(0 5)">{both}{slab.replace('stroke="none"', 'stroke-width="16"')}</g></g>
<g fill="#0d0c10" stroke="#0d0c10" stroke-width="32"><g transform="translate(-2 9)">{both}</g>{both}{slab}</g>
<g fill="url(#y)" stroke="url(#y)" stroke-width="3">{crash}<g transform="translate(34 122)">{dash}</g></g>
<path transform="translate(28 118)" fill="url(#r)" stroke="url(#r)" stroke-width="7" d="{amp}"/>
<path fill="#0d0c10" d="{chips(w1, 92)}"/><path transform="translate(34 122)" fill="#0d0c10" d="{chips(w2, 92)}"/>
</g></svg>'''
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public/menu/logo.svg")
open(out, "w").write(svg)
print("logo", len(svg), w1, w2)
