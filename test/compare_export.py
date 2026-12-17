"""对比「原始 foreignObject 渲染」与「转真 <text> 后渲染」两张 PNG 的差异 + 检查 PDF 文本/页面。
用法: python test/compare_export.py out/export
报告写入 <exp>/compare-report.txt（UTF-8）。
"""
import sys, os, glob, logging
logging.getLogger('pdfminer').setLevel(logging.CRITICAL)
logging.getLogger('pdfplumber').setLevel(logging.CRITICAL)

from PIL import Image, ImageChops, ImageStat
import pdfplumber

exp = sys.argv[1] if len(sys.argv) > 1 else 'out/export'
lines = []

for raw in sorted(glob.glob(os.path.join(exp, 'raw-*.png'))):
    cid = os.path.basename(raw)[4:-4]
    text_png = os.path.join(exp, f'case-{cid}.png')
    a = Image.open(raw).convert('RGB')
    b = Image.open(text_png).convert('RGB')
    if a.size != b.size:
        lines.append(f'[{cid}] SIZE MISMATCH raw={a.size} text={b.size}')
        continue
    diff = ImageChops.difference(a, b)
    stat = ImageStat.Stat(diff)
    gray = diff.convert('L')
    hist = gray.histogram()
    total = sum(hist)
    changed = sum(hist[30:]) / total * 100 if total else 0
    lines.append(f'[{cid}] png={a.size[0]}x{a.size[1]} mean_abs_diff={sum(stat.mean)/3:.2f} changed(>30)={changed:.2f}%')

for pdf in sorted(glob.glob(os.path.join(exp, 'case-*.pdf'))):
    cid = os.path.basename(pdf)[5:-4]
    with pdfplumber.open(pdf) as doc:
        pages = len(doc.pages)
        texts = []
        maxbottom = 0
        for p in doc.pages:
            texts.append((p.extract_text() or '').replace('\n', ' / '))
            for w in p.extract_words():
                maxbottom = max(maxbottom, w['bottom'])
            ph = p.height
            pw = p.width
        joined = ' '.join(texts)
        sample = joined[:100]
        lines.append(f'[{cid}] pdf pages={pages} size={pw:.0f}x{ph:.0f}pt chars={len(joined.replace(" ", ""))} maxbottom={maxbottom:.0f}/{ph:.0f} text="{sample}"')

report = '\n'.join(lines) + '\n'
with open(os.path.join(exp, 'compare-report.txt'), 'w', encoding='utf-8') as f:
    f.write(report)
print('report written:', os.path.join(exp, 'compare-report.txt'))
