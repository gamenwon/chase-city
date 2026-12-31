"""Builds the menus' web fonts (offline; the logo: scripts/logo.py; the results are committed).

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
