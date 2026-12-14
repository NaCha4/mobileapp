"""Build the small UI font. Run with fonttools and brotli installed."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1] / "public"
font = TTFont(root / "vendor/pretendard.woff2", recalcTimestamp=False)
text = "".join(p.read_text(encoding="utf8") for p in root.glob("*.jsx"))
chars = set(range(32, 127)) | set(range(0x3131, 0x3164)) | set(map(ord, text))
# LoginTitle types Hangul syllables in stages, including the open syllable.
chars.update(c - (c - 0xAC00) % 28 for c in list(chars) if 0xAC00 <= c <= 0xD7A3)
subsetter = subset.Subsetter()
subsetter.populate(unicodes=chars)
subsetter.subset(font)
# Use a distinct name for the modified font under the SIL OFL.
names = font["name"]
for record in names.names:
    if record.nameID in (1, 3, 4, 6, 16, 25):
        record.string = "EricaUI".encode(record.getEncoding())
font.save(root / "vendor/erica-ui.woff2")
