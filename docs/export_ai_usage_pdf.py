#!/usr/bin/env python3
"""Render AI_USAGE.md to a clean PDF."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "AI_USAGE.md"
HTML_OUT = ROOT / "AI_USAGE_preview.html"
PDF_OUT = ROOT / "AI_USAGE.pdf"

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
h3 {
  margin: 7mm 0 3mm;
  font-size: 12.5pt;
  line-height: 1.35;
  font-weight: 800;
  color: #111827;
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
  font-size: 9.7pt;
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
.meta {
  margin: 0 0 7mm;
  padding: 0;
  color: #374151;
}
.meta div { margin: 0.8mm 0; }
@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
"""


def normalize_markdown(text: str) -> str:
    text = text.replace("\r\n", "\n")
    text = re.sub(
        r"# AI 활용 기술 문서\n\n"
        r"프로젝트: \*\*언더다크 버디즈 \(Underdark Buddies\)\*\*  \n"
        r"서비스: (.*?)  \n"
        r"플레이 링크: (.*?)  \n"
        r"소스 링크: (.*?)\n",
        "# AI 활용 기술 문서\n\n"
        '<div class="meta">\n'
        r'<div><strong>서비스</strong> \1</div>\n'
        r'<div><strong>플레이</strong> \2</div>\n'
        r'<div><strong>소스</strong> \3</div>\n'
        '</div>\n',
        text,
    )
    return text


def main() -> None:
    md = normalize_markdown(SRC.read_text(encoding="utf-8"))
    body = markdown.markdown(md, extensions=["tables", "attr_list", "md_in_html"])
    html_doc = f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>AI 활용 기술 문서</title>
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
