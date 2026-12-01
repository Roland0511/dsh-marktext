#!/usr/bin/env python3
"""生成文字版 PDF 用的内嵌字体子集（src/renderer/fonts/）。

为什么需要单独生成：
  浏览器打印会自动内嵌系统字体，但插件没有那条通道；用 jsPDF 画文字必须自带 TTF。
  直接把完整中文字体（十几 MB）打进去太重，所以这里用 fontTools 做子集化：
  只保留 GB2312 一级常用字（3755 个）+ 常用标点 + ASCII，再 gzip。
  jsPDF 生成 PDF 时还会按实际用到的字形二次子集，所以导出的 PDF 很小。

依赖：python3 + fontTools（pip install fonttools），以及能访问 GitHub 的网络。
用法：python3 scripts/make-fonts.py
产物：src/renderer/fonts/*.ttf.gz 与 coverage.json（需提交到仓库）。
"""

import gzip
import json
import os
import urllib.parse
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(HERE, "..", "src", "renderer", "fonts"))
CACHE_DIR = os.path.join(HERE, ".fonts-cache")

SOURCES = {
    "noto-sans-sc": "https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf",
    "noto-sans-italic": "https://raw.githubusercontent.com/google/fonts/main/ofl/notosans/NotoSans-Italic%5Bwdth,wght%5D.ttf",
    "jetbrains-mono": "https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf",
}

# 拉丁字符：ASCII + Latin-1 + 常用标点/符号/箭头/框线（代码块里的树形图、表格里的 ✓）
LATIN = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x100))
    + list(range(0x2000, 0x2070))
    + list(range(0x20A0, 0x20D0))
    + list(range(0x2190, 0x21A0))
    + list(range(0x2500, 0x25A0))
    + list(range(0x2580, 0x25A0))
    + [0x2022, 0x2026, 0x00B7, 0x00A9, 0x00AE, 0x2122, 0x2212, 0x221A, 0x221E, 0x2248, 0x2260, 0x2264, 0x2265, 0x2713, 0x2714, 0x2717, 0x2718]
)


def gb2312_level1_hanzi():
    """GB2312 一级汉字：0xB0A1–0xD7F9，共 3755 个，覆盖日常简体中文。"""
    chars = set()
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(ord(bytes([hi, lo]).decode("gb2312")))
            except Exception:
                continue
    return chars


def gb2312_symbols():
    """GB2312 的标点/全角区（0xA1A1–0xA9FE）。"""
    chars = set()
    for hi in range(0xA1, 0xAA):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(ord(bytes([hi, lo]).decode("gb2312")))
            except Exception:
                continue
    return chars


CJK = gb2312_level1_hanzi() | gb2312_symbols()
FULL = (
    CJK
    | set(LATIN)
    | set(range(0x3000, 0x3040))  # CJK 标点
    | set(range(0xFF00, 0xFFF0))  # 全角字符
)

JOBS = [
    # (源字体, 输出文件, 可变字体轴, 字符集)
    ("noto-sans-sc", "NotoSansSC-Regular-l1.ttf.gz", {"wght": 400}, FULL),
    ("noto-sans-sc", "NotoSansSC-Bold-l1.ttf.gz", {"wght": 700}, FULL),
    ("noto-sans-italic", "NotoSans-Italic-latin.ttf.gz", {"wght": 400, "wdth": 100}, LATIN),
    ("jetbrains-mono", "JetBrainsMono-Regular-latin.ttf.gz", {"wght": 400}, LATIN),
]

COVERAGE_KEYS = {
    "NotoSansSC-Regular-l1.ttf.gz": "noto-sans-sc-regular",
    "NotoSansSC-Bold-l1.ttf.gz": "noto-sans-sc-bold",
    "NotoSans-Italic-latin.ttf.gz": "noto-sans-italic-latin",
    "JetBrainsMono-Regular-latin.ttf.gz": "jetbrains-mono-latin",
}


def download(name, url):
    os.makedirs(CACHE_DIR, exist_ok=True)
    path = os.path.join(CACHE_DIR, os.path.basename(urllib.parse.urlparse(url).path))
    if not os.path.exists(path):
        print(f"downloading {name} ...")
        urllib.request.urlretrieve(url, path)
    return path


def subset_font(source_path, axes, unicodes):
    font = TTFont(source_path)
    font = instantiateVariableFont(font, axes, inplace=False)
    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_legacy = True
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.recalc_bounds = True
    options.drop_tables += ["DSIG"]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=sorted(unicodes))
    subsetter.subset(font)
    return font


def ranges_of(codepoints):
    ranges = []
    start = previous = codepoints[0]
    for code in codepoints[1:]:
        if code == previous + 1:
            previous = code
            continue
        ranges.append([start, previous])
        start = previous = code
    ranges.append([start, previous])
    return ranges


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    coverage = {}
    for source, filename, axes, chars in JOBS:
        source_path = download(source, SOURCES[source])
        font = subset_font(source_path, axes, chars)
        ttf_path = os.path.join(OUT_DIR, filename.removesuffix(".gz"))
        font.save(ttf_path)
        with open(ttf_path, "rb") as handle:
            raw = handle.read()
        with open(os.path.join(OUT_DIR, filename), "wb") as handle:
            handle.write(gzip.compress(raw, 9))
        os.remove(ttf_path)
        codepoints = sorted(font.getBestCmap().keys())
        coverage[COVERAGE_KEYS[filename]] = ranges_of(codepoints)
        print(f"{filename}: {len(raw)} bytes, {len(codepoints)} glyphs")

    coverage_path = os.path.join(OUT_DIR, "coverage.json")
    with open(coverage_path, "w", encoding="utf-8") as handle:
        json.dump(coverage, handle, separators=(",", ":"))
    print(f"coverage.json: {os.path.getsize(coverage_path)} bytes")


if __name__ == "__main__":
    main()
