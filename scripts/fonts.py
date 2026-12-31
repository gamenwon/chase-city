"""Builds the menus' web fonts and the logo (offline; the results are committed).

  pip install fonttools brotli
  python3 scripts/fonts.py <dir with the OFL sources>

Sources (SIL Open Font License 1.1, google/fonts):
  teko_Teko-wght.ttf              -> chase-display(.woff2, -italic.woff2)
  blackhansans_BlackHanSans-Regular.ttf -> chase-kr-display(-italic).woff2
  notosanskr_NotoSansKR-wght.ttf  -> chase-kr-text.woff2 (weight 700)
  lilitaone_LilitaOne-Regular.ttf -> chase-button.woff2 (the buttons' lettering)
The Korean files hold only the syllables the game's own text uses; any
other syllable falls back to the page's Noto Sans KR. Run it again after
adding Korean text to the menus.
"""
import glob, math, os, re, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.subset import Subsetter, Options
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

src = sys.argv[1]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
out = os.path.join(root, "src/ui/fonts")
SLANT = math.tan(math.radians(11))

text = open(os.path.join(root, "index.html"), encoding="utf8").read()
for f in glob.glob(os.path.join(root, "src/**/*.js"), recursive=True):
    text += open(f, encoding="utf8").read()
hangul = {c for c in text if "\uac00" <= c <= "\ud7a3"}
latin = {chr(c) for c in range(0x20, 0x7F)} | set("·×…→←↻✔✓★☆◀▶–—‹›°")


def subset(font, chars):
    o = Options()
    o.layout_features = ["kern", "liga"]
    o.name_IDs = [0, 1, 2, 13, 14]
    s = Subsetter(o)
    s.populate(unicodes=[ord(c) for c in chars])
    s.subset(font)


def slant(font):
    gs, glyf = font.getGlyphSet(), font["glyf"]
    new = {}
    for n in font.getGlyphOrder():
        rec = DecomposingRecordingPen(gs)
        gs[n].draw(rec)
        pen = TTGlyphPen(None)
        rec.replay(TransformPen(pen, (1, 0, SLANT, 1, -SLANT * 300 * font["head"].unitsPerEm / 1000, 0)))
        new[n] = pen.glyph()
    for n, g in new.items():
        glyf[n] = g
        g.recalcBounds(glyf)
        font["hmtx"][n] = (font["hmtx"][n][0], getattr(g, "xMin", 0) or 0)


def metrics(font, cap):
    """Capitals centred in the line box (the sources sit low or high)."""
    upm = font["head"].unitsPerEm
    pad = round((upm - cap) / 2)
    h, o = font["hhea"], font["OS/2"]
    h.ascent = o.sTypoAscender = o.usWinAscent = cap + pad
    o.usWinDescent = pad
    h.descent = o.sTypoDescender = -pad
    h.lineGap = o.sTypoLineGap = 0


def rename(font, name):
    for r in font["name"].names:
        if r.nameID == 1:
            r.string = name


def save(font, name):
    for t in ("fpgm", "prep", "cvt ", "gasp", "hdmx"):
        if t in font:
            del font[t]
    for n in font["glyf"].glyphs:
        g = font["glyf"][n]
        if hasattr(g, "program"):
            g.program.fromBytecode(b"")
    font.flavor = "woff2"
    p = os.path.join(out, name + ".woff2")
    font.save(p)
    print(name, os.path.getsize(p))


def teko():
    f = instantiateVariableFont(TTFont(f"{src}/teko_Teko-wght.ttf"), {"wght": 700})
    subset(f, latin)
    return f


def cap(font):
    g = font["glyf"][font.getBestCmap()[ord("H")]]
    return g.yMax


for it in (False, True):
    f = teko()
    c = cap(f)
    if it:
        slant(f)
    metrics(f, c)
    rename(f, "Chase Display")
    save(f, "chase-display" + ("-italic" if it else ""))
    k = TTFont(f"{src}/blackhansans_BlackHanSans-Regular.ttf")
    subset(k, hangul | set(" "))
    if it:
        slant(k)
    metrics(k, round(k["head"].unitsPerEm * 0.70))
    rename(k, "Chase KR Display")
    save(k, "chase-kr-display" + ("-italic" if it else ""))
n = instantiateVariableFont(TTFont(f"{src}/notosanskr_NotoSansKR-wght.ttf"), {"wght": 700})
subset(n, hangul | latin | set("「」“”‘’₩"))
rename(n, "Chase KR Text")
save(n, "chase-kr-text")
b = TTFont(f"{src}/lilitaone_LilitaOne-Regular.ttf")
subset(b, latin)
metrics(b, cap(b))
rename(b, "Chase Button")
save(b, "chase-button")

# ---- the logo: two slanted lines rising to the right, a speed cut through
# the letters, the lime // and the two lime strokes.
f = teko()
gs, cmap, C = f.getGlyphSet(), f.getBestCmap(), cap(f)


def word(w, x, y, size, track=0):
    s, d = size / C, ""
    for ch in w:
        g = cmap[ord(ch)]
        pen = SVGPathPen(gs, lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
        gs[g].draw(TransformPen(pen, (s, 0, 0, -s, x, y)))
        d += pen.getCommands()
        x += gs[g].width * s + track
    return d, x


a, ax = word("CHASE", 0, 0, 150, 3)
b, bx = word("CITY", 0, 0, 150, 3)
CREAM, LIME = "#f8efda", "#dcff2e"


def bar(x, y, h, w):
    return f"M{x:.1f} {y:.1f}h{w}v{-h}h{-w}z"


logo = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-26 -22 700 440" role="img" aria-label="CHASE CITY">
<defs><mask id="c" maskUnits="userSpaceOnUse" x="-60" y="-220" width="800" height="460"><path fill="#fff" d="M-60-220H760V260H-60z"/><path stroke="#000" stroke-width="6" d="M-40-62 {ax:.0f}-84M-40 104 {bx + 20:.0f} 82"/></mask></defs>
<g transform="translate(320 200) rotate(-5) skewX(-14) translate({-ax / 2:.1f} -14)">
<g transform="translate(0 8)" fill="#05090c" stroke="#05090c" stroke-width="16" stroke-linejoin="round"><path d="{a}"/><path transform="translate(8 166)" d="{b}{bar(bx + 14, 0, 150, 30)}{bar(bx + 58, 0, 150, 30)}"/></g>
<g mask="url(#c)"><path fill="{CREAM}" d="{a}"/><path fill="{CREAM}" transform="translate(8 166)" d="{b}"/></g>
<path fill="{LIME}" transform="translate(8 166)" d="{bar(bx + 14, 0, 150, 30)}{bar(bx + 58, 0, 150, 30)}"/>
<path fill="{LIME}" d="M-62-112-26-176H{ax + 30:.0f}l-40 8H-20l-30 56zM{ax + 10:.0f} 192H-20l-14 8H{ax - 40:.0f}z"/>
</g></svg>'''
open(os.path.join(root, "public/menu/logo.svg"), "w").write(logo)
print("logo", len(logo), ax, bx)
