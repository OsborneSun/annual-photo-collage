"""Build the five additional offline numeral faces from OFL font packages.

Requires the FontTools and Brotli/Node.js setup used in serifs.py.
In an empty cache folder, run:
    npm pack --ignore-scripts @fontsource/bebas-neue@6.0.0 @fontsource/fredoka@6.0.0 @fontsource/kalam@6.0.0 @fontsource/cormorant-garamond@6.0.0 @fontsource/orbitron@6.0.0
Then run python -B tools/additional.py path/to/cache from the project root.
"""
import io
import json
from pathlib import Path
import sys
import tarfile

from serifs import TTFont, outline


FACES = [
    ("condensed", "窄体黑体", "bebas-neue", 400, "Bebas Neue"),
    ("soft", "圆润粗体", "fredoka", 700, "Fredoka Bold"),
    ("hand", "手写体", "kalam", 700, "Kalam Bold"),
    ("garamond", "古典衬线", "cormorant-garamond", 600, "Cormorant Garamond SemiBold"),
    ("tech", "科技方体", "orbitron", 700, "Orbitron Bold"),
]


def generate(cache):
    dest = Path(__file__).resolve().parents[1]
    library = []
    licenses = {}
    for key, label, family, weight, name in FACES:
        with tarfile.open(cache / f"fontsource-{family}-6.0.0.tgz") as source:
            license_text = source.extractfile("package/LICENSE").read()
            assert b"SIL OPEN FONT LICENSE Version 1.1" in license_text
            licenses[key] = license_text
            font_path = f"package/files/{family}-latin-{weight}-normal.woff2"
            font = TTFont(io.BytesIO(source.extractfile(font_path).read()))
        assert font["OS/2"].usWeightClass == weight
        cmap = font.getBestCmap()
        glyphs = font.getGlyphSet()
        names = [cmap[ord(i)] for i in "0123456789"]
        if "GSUB" in font:
            gsub = font["GSUB"].table
            for feature in gsub.FeatureList.FeatureRecord:
                if feature.FeatureTag == "lnum":
                    for idx in feature.Feature.LookupListIndex:
                        for table in gsub.LookupList.Lookup[idx].SubTable:
                            names = [table.mapping.get(g, g) for g in names]
        digits = [outline(glyphs, glyphs[n]) for n in names]
        assert len(set(d["d"] for d in digits)) == 10
        print(key, name, [(d["w"], d["h"]) for d in digits])
        library.append(dict(id=key, name=name, label=label, digits=digits))
    for key, data in licenses.items():
        (dest / "assets" / "fonts" / f"{key}-OFL.txt").write_bytes(data)
    (dest / "models" / "additional.json").write_text(
        json.dumps(library, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
