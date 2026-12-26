"""Generate the ten year glyphs per style from the upstream OFL outlines.

Requirements: Python 3, FontTools and either Brotli or Node.js.
In an empty cache directory run:
    npm pack --ignore-scripts @fontsource/playfair-display@6.0.0 @fontsource/lora@6.0.0 @fontsource/bitter@6.0.0
Then run python tools/serifs.py path/to/cache in the project directory.
"""
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
from types import SimpleNamespace

from fontTools.ttLib import TTFont, woff2
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path


def decompress(data):
    return subprocess.run(
        ["node", "-e", "process.stdout.write(require('node:zlib').brotliDecompressSync(require('node:fs').readFileSync(0)))"],
        input=data, capture_output=True, check=True,
    ).stdout


if not woff2.haveBrotli:
    woff2.brotli = SimpleNamespace(decompress=decompress)
    woff2.haveBrotli = True


def number(x):
    return f"{x:.3f}".rstrip("0").rstrip(".")


def outline(glyphs, glyph):
    pen = BoundsPen(glyphs)
    glyph.draw(pen)
    left, bottom, right, top = pen.bounds
    svg = SVGPathPen(glyphs, ntos=number)
    glyph.draw(TransformPen(svg, (1, 0, 0, -1, -left, top)))
    path = svg.getCommands()
    width, height = right - left, top - bottom
    check = BoundsPen(None)
    parse_path(path, check)
    assert max(abs(a-b) for a, b in zip(check.bounds, (0, 0, width, height))) < .002
    return dict(d=path, w=round(width, 3), h=round(height, 3))


def main(cache):
    root = Path(__file__).resolve().parents[1]
    licences = root / "assets" / "fonts"
    licences.mkdir(exist_ok=True)
    result = []
    for key, label, package, face, source_name in [
        ("editorial", "典雅衬线", "playfair-display", "700-normal", "Playfair Display Bold"),
        ("italic", "斜体衬线", "lora", "600-italic", "Lora SemiBold Italic"),
        ("slab", "粗衬线", "bitter", "900-normal", "Bitter Black"),
    ]:
        with tarfile.open(cache / f"fontsource-{package}-6.0.0.tgz") as bundle:
            licence = bundle.extractfile("package/LICENSE").read()
            assert b"SIL OPEN FONT LICENSE Version 1.1" in licence
            (licences / f"{key}-OFL.txt").write_bytes(licence)
            data = bundle.extractfile(f"package/files/{package}-latin-{face}.woff2").read()
        font = TTFont(io.BytesIO(data))
        glyphs = font.getGlyphSet()
        cmap = font.getBestCmap()
        names = [cmap[ord(s)] for s in "0123456789"]
        # Year numbers need a common cap height, including in Playfair Display
        # which would otherwise use shorter old-style 0, 1 and 2 by default.
        gsub = font["GSUB"].table
        for feature in gsub.FeatureList.FeatureRecord:
            if feature.FeatureTag == "lnum":
                for i in feature.Feature.LookupListIndex:
                    for table in gsub.LookupList.Lookup[i].SubTable:
                        names = [table.mapping.get(name, name) for name in names]
        digits = [outline(glyphs, glyphs[name]) for name in names]
        assert font["OS/2"].usWeightClass == int(face[:3])
        print(key, source_name, [(g["w"], g["h"]) for g in digits])
        result.append(dict(id=key, name=source_name, label=label, digits=digits))
    (root / "models" / "serifs.json").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]))
