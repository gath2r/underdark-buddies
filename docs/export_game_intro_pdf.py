#!/usr/bin/env python3
"""Render GAME_INTRO.md to a clean, submission-ready PDF."""
from __future__ import annotations

import html
import re
import subprocess
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "GAME_INTRO.md"
HTML_OUT = ROOT / "GAME_INTRO_preview.html"
PDF_OUT = ROOT / "GAME_INTRO.pdf"

CSS = """
@page { size: A4; margin: 18mm 18mm 17mm; }
* { box-sizing: border-box; }
body {
  margin: 0;
  color: #171923;
  background: #fff;
  font-family: "Noto Sans CJK KR", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", Arial, sans-serif;
  font-size: 10.8pt;
  line-height: 1.68;
  letter-spacing: -0.01em;
}
main { max-width: 100%; }
h1 {
  margin: 0 0 10mm;
  font-size: 23pt;
  line-height: 1.25;
  font-weight: 800;
  letter-spacing: -0.04em;
  color: #111827;
}
h2 {
  margin: 12mm 0 4mm;
  padding-top: 1mm;
  font-size: 15.5pt;
  line-height: 1.35;
  font-weight: 800;
  letter-spacing: -0.035em;
  color: #111827;
  break-after: avoid;
}
p { margin: 0 0 4.2mm; }
strong { font-weight: 750; color: #111827; }
a { color: #1f4f9c; text-decoration: none; }
ul, ol { margin: 2mm 0 5mm 0; padding-left: 6.2mm; }
li { margin: 1.2mm 0; padding-left: 0.5mm; }
table {
  width: 100%;
  border-collapse: collapse;
  margin: 4mm 0 7mm;
  font-size: 9.8pt;
  break-inside: avoid;
}
th, td {
  border-bottom: 0.35pt solid #e5e7eb;
  padding: 2.4mm 2.2mm;
  vertical-align: top;
}
th {
  text-align: left;
  font-weight: 750;
  background: #f8fafc;
  color: #111827;
}
img {
  display: block;
  width: auto;
  max-width: 58%;
  max-height: 132mm;
  margin: 4mm auto 7mm;
  border: 0.45pt solid #e5e7eb;
  border-radius: 5mm;
  background: transparent;
  box-shadow: none;
  object-fit: contain;
  break-inside: avoid;
}
p:has(img) {
  margin: 0 0 5mm;
  background: transparent !important;
  break-inside: avoid;
  text-align: center;
}
hr { border: 0; border-top: 0.5pt solid #e5e7eb; margin: 8mm 0; }
.lead {
  margin: 0 0 7mm;
  padding: 4mm 5mm;
  border-left: 3pt solid #27324a;
  background: #f9fafb;
  font-size: 11.2pt;
}
.meta {
  margin: 0 0 7mm;
  padding: 0;
  color: #374151;
}
.meta div { margin: 0.8mm 0; }
.section-note { color: #4b5563; }
@media print {
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
"""


def normalize_markdown(text: str) -> str:
    text = text.replace("\r\n", "\n")
    # Keep the title as h1, but turn the initial project fields into a compact meta block.
    text = re.sub(
        r"# 언더다크 버디즈 게임 소개(?: 및 설명서)?\n\n"
        r"프로젝트명: \*\*언더다크 버디즈 \(Underdark Buddies\)\*\*  \n"
        r"장르: (.*?)  \n"
        r"플레이 링크: (.*?)  \n"
        r"소스 링크: (.*?)\n",
        "# 언더다크 버디즈 게임 소개\n\n"
        '<div class="meta">\n'
        r'<div><strong>장르</strong> \1</div>\n'
        r'<div><strong>플레이</strong> \2</div>\n'
        r'<div><strong>소스</strong> \3</div>\n'
        '</div>\n',
        text,
    )
    text = text.replace("## 1. 한 줄 소개\n\n", "## 1. 게임 개요\n\n")
    text = text.replace(
        "언더다크 버디즈는 귀여운 동물 캐릭터들이 어두운 지하 던전을 탐험하며, 캐릭터 고유 능력·유물 조합·업보 단계·하드코어/무한 모드로 반복 플레이의 깊이를 만드는 모바일 웹 로그라이트 게임입니다.",
        '<p class="lead">동물 캐릭터를 골라 지하 던전을 돌파하는 모바일 로그라이트입니다. 짧은 판마다 전투, 유물 선택, 성장 재화를 반복하고, 하드코어·무한 모드로 다시 도전하도록 설계했습니다.</p>',
    )
    return text


def main() -> None:
    md = normalize_markdown(SRC.read_text(encoding="utf-8"))
    body = markdown.markdown(md, extensions=["tables", "attr_list", "md_in_html"])
    html_doc = f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>언더다크 버디즈 게임 소개</title>
<style>{CSS}</style>
</head>
<body><main>{body}</main></body>
</html>
"""
    HTML_OUT.write_text(html_doc, encoding="utf-8")
    subprocess.run(
        [
            "google-chrome",
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu",
            "--run-all-compositor-stages-before-draw",
            f"--print-to-pdf={PDF_OUT}",
            "--no-pdf-header-footer",
            HTML_OUT.as_uri(),
        ],
        check=True,
        cwd=str(ROOT),
    )
    print(PDF_OUT)


if __name__ == "__main__":
    main()
