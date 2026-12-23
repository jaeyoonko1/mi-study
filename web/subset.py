"""Subset local fonts and emit standalone CSS on stdout for web/build.mjs."""

import base64
from io import BytesIO
from pathlib import Path
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

FONTS = Path(__file__).parent / "fonts"
NOTO = Path(r"C:\Windows\Fonts\NotoSansKR-VF.ttf")
OPTIONAL = ("Inter", "JetBrains Mono")


def notice_for(family: str, font: TTFont) -> str:
    path = FONTS / (family.replace(" ", "") + "-OFL.txt")
    copyright_text = font["name"].getDebugName(0)
    if not copyright_text:
        raise ValueError(f"{family}: 저작권 정보 없음")
    if family in OPTIONAL and not path.exists():
        license_info = " ".join(font["name"].getDebugName(i) or "" for i in (13, 14))
        if "Open Font License" not in license_info and "OFL" not in license_info:
            raise ValueError(f"{family}: OFL 고지 확인 필요 ({path})")
        standard = (FONTS / "NotoSansKR-OFL.txt").read_text(encoding="utf-8")
        ofl = standard[standard.index("SIL OPEN FONT LICENSE Version 1.1"):]
        path.write_text(f"{copyright_text}\n\n{ofl}", encoding="utf-8", newline="\n")
    notice = path.read_text(encoding="utf-8").strip()
    if copyright_text not in notice or "OTHER DEALINGS IN THE FONT SOFTWARE." not in notice:
        raise ValueError(f"{path}: 저작권 또는 OFL 전문 확인 필요")
    return notice


def font_face(family: str, font: TTFont, text: str) -> str:
    weight = str(font["OS/2"].usWeightClass)
    style = "italic" if font["OS/2"].fsSelection & 1 else "normal"
    if "fvar" in font:
        for axis in font["fvar"].axes:
            if axis.axisTag == "wght":
                weight = f"{axis.minValue:g} {axis.maxValue:g}"

    options = subset.Options()
    options.name_IDs += [0, 13, 14]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    font.flavor = "woff2"
    output = BytesIO()
    font.save(output)
    data = base64.b64encode(output.getvalue()).decode("ascii")
    return (
        f'@font-face{{font-family:"{family}";font-style:{style};font-weight:{weight};'
        f'font-display:swap;src:url(data:font/woff2;base64,{data}) format("woff2")}}'
    )


def main() -> None:
    text = sys.stdin.read()
    included: set[str] = set()
    candidates = sorted(p for p in FONTS.iterdir() if p.suffix.lower() in {
        ".ttf", ".otf", ".woff", ".woff2"
    })
    for path in [NOTO, *candidates]:
        with TTFont(path, recalcTimestamp=False) as font:
            family = font["name"].getBestFamilyName()
            if path == NOTO:
                if family != "Noto Sans KR":
                    raise ValueError(f"{path}: Noto Sans KR 필요")
            elif family not in OPTIONAL:
                continue
            notice = notice_for(family, font)
            if family not in included:
                print(f"/* {notice} */")
            print(font_face(family, font, text))
            included.add(family)
    for family in OPTIONAL:
        if family not in included:
            print(f"{family} 없음 · 시스템 글꼴로 대체", file=sys.stderr)


if __name__ == "__main__":
    main()
