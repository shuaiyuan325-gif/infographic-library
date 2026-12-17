#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""P2-7 文字溢出 / 遮挡体检（pdfplumber 抽 PDF 文字层 bbox，对照 SVG 的 viewBox 与脚注组）。

检查项：
  1) 文字越界：任何文字块超出页面（= viewBox）边界 → text-overflow
  2) 贴边：文字距页面四边 < MIN_EDGE_PT（默认 6pt≈8px）→ edge-margin
  3) 正文压脚注：正文文字底边贴到/越过脚注分隔线 → body-crosses-divider
  4) 脚注区：脚注文字在分隔线下方、底边距内；缺字 / 多字 / 线上方 → footnote-missing / footnote-zone / footnote-above-rule / footnote-low
  5) 文字互相遮挡：两文字块 bbox 明显相交 → text-overlap
  6) 页面比例必须等于 viewBox（Chrome 打印未缩放/未裁切）→ page-aspect

用法：
  python test/check-layout.py                 # 验收：自检 + 导出 7 个用例 PDF（缺/过期自动重导）+ 长标题负向 → 全查
  python test/check-layout.py --refresh       # 强制重导全部 PDF 再查
  python test/check-layout.py --self-test     # 只跑判定逻辑自检（不导出）
  python test/check-layout.py --audit out/export --svg-dir out   # 只体检已有 PDF 目录
  python test/check-layout.py --json out/layout-check/report.json

为什么用 PDF 文字层：导出 PDF 的页面尺寸 = viewBox × 0.75pt，pdfplumber 的 word bbox 是真实排版位置，
能独立验证「文字有没有出画布 / 压到脚注 / 互相叠字」，不依赖本库自己的 SVG 解析。
（图形/图标与文字的遮挡不在 PDF 文字层里，仍靠 PNG 目检 / PPTX OOXML 验收。）
"""
import argparse
import html as html_mod
import json
import logging
import re
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

logging.getLogger("pdfminer").setLevel(logging.CRITICAL)
logging.getLogger("pdfplumber").setLevel(logging.CRITICAL)

try:
    import pdfplumber
except Exception as exc:  # pragma: no cover
    print("需要 pdfplumber：python -m pip install pdfplumber（%s）" % exc)
    sys.exit(2)

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent.parent
OUT_BASE = ROOT / "out"
WORK = OUT_BASE / "layout-check"
CASE_IDS = ["A", "C", "E", "F", "G", "J", "O"]

# 阈值（pt；1pt = 1/72in，导出比例 0.75pt / SVG px）
MIN_EDGE_PT = 6.0          # 文字距页面四边最小留白（≈8px）；实测脚注底 11.8pt、左侧 15pt
BODY_RULE_GAP_PT = 1.0     # 正文底边至少离分隔线 1pt（正常留白 20pt+）
FOOT_RULE_GAP_PT = 0.5     # 脚注文字顶边至少低于分隔线 0.5pt
OVERLAP_MIN_PT = 1.0       # 两文字框相交宽高都 >1pt 才算遮挡
OVERLAP_MIN_RATIO = 0.12   # 且相交面积 ≥ 较小文字框的 12%
ASPECT_TOL = 0.012

LONG_TITLE = "两个方案 在联合推广合作中的全部合作条件与收益机制对照以及基础资金递增条款说明"
TITLE_ORIG = "两个方案的合作条件对照"


def run_export(svg_path, out_base_or_dir, extra=None):
    """调用 scripts/export.mjs（Node）导出 PDF。extra 传 '--no-svg' 等。"""
    cmd = ["node", str(ROOT / "scripts" / "export.mjs"), str(svg_path), "--out", str(out_base_or_dir), "--no-font"]
    cmd += extra or ["--no-svg", "--no-png", "--no-pptx"]
    r = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise RuntimeError("导出失败（exit %s）：%s" % (r.returncode, (r.stderr or r.stdout or "")[-400:]))
    return r.stdout


def parse_svg(svg_text):
    """取 viewBox 与脚注组（分隔线 y + 各行文字原文）。"""
    m = re.search(r'viewBox="([^"]+)"', svg_text)
    vb = None
    if m:
        parts = [float(x) for x in m.group(1).replace(",", " ").split()]
        if len(parts) == 4:
            vb = parts
    foot = {"has": False, "rule_y": None, "lines": []}
    fm = re.search(r'<g id="ig-footnote">([\s\S]*?)</g>', svg_text)
    if fm:
        grp = fm.group(1)
        foot["has"] = True
        rm = re.search(r'<rect\b[^>]*\by="([-\d.]+)"', grp)
        if rm:
            foot["rule_y"] = float(rm.group(1))
        for raw in re.findall(r"<text\b[^>]*>([^<]*)</text>", grp):
            txt = html_mod.unescape(raw).strip()
            if txt:
                foot["lines"].append(txt)
    return vb, foot


def normalize_text(s):
    """比对用：NFKC + 连字符族归一（PDF 字体常把 – 映射成 ‒ 等）+ 去空白。"""
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]", "-", s)
    return re.sub(r"\s+", "", s)


def empty_foot():
    return {"has": False, "rule_pt": None, "body_max_bottom": None, "gap_pt": None, "svg_lines": 0, "pdf_lines": 0, "missing": []}


def evaluate(words, pw, ph, vb, foot_svg):
    """纯判定（可单测）：words 为 pdfplumber word dict；返回 issues/margins/foot/overlaps/ok。"""
    out = {"ok": False, "issues": [], "words": len(words), "margins": None, "foot": empty_foot(), "overlaps": []}
    minx, miny, vbw, vbh = vb
    sy = ph / vbh

    # 0) 页面比例应等于 viewBox（Chrome 打印未缩放/未裁切）
    if abs((pw / ph) / (vbw / vbh) - 1) > ASPECT_TOL:
        out["issues"].append({
            "code": "page-aspect",
            "msg": "页面比例 %.4f 与 viewBox 比例 %.4f 不一致（缩放/裁切异常）" % (pw / ph, vbw / vbh),
        })

    if not words:
        out["issues"].append({"code": "no-text", "msg": "PDF 文字层为空（文字可能被转成曲线或未导出）"})
        return out

    # 1) 越界 / 贴边：逐词检查四边
    left = min(w["x0"] for w in words)
    top = min(w["top"] for w in words)
    right = pw - max(w["x1"] for w in words)
    bottom = ph - max(w["bottom"] for w in words)
    out["margins"] = {"left": round(left, 2), "top": round(top, 2), "right": round(right, 2), "bottom": round(bottom, 2)}
    over_word = None
    for w in words:
        if w["x0"] < 0 or w["x1"] > pw or w["top"] < 0 or w["bottom"] > ph:
            over_word = w
            break
    if over_word is not None:
        w = over_word
        out["issues"].append({
            "code": "text-overflow",
            "msg": "文字超出画布：『%s』bbox=(%.1f, %.1f, %.1f, %.1f) 页面=%.1fx%.1fpt（左越界 %.1f / 右越界 %.1f）"
            % (w["text"], w["x0"], w["top"], w["x1"], w["bottom"], pw, ph, max(0, -w["x0"]), max(0, w["x1"] - pw)),
            "word": w["text"],
        })
    else:
        tight = []
        for w in words:
            ml, mr, mt, mb = w["x0"], pw - w["x1"], w["top"], ph - w["bottom"]
            if min(ml, mr, mt, mb) < MIN_EDGE_PT:
                tight.append((min(ml, mr, mt, mb), w))
        if tight:
            tight.sort(key=lambda x: x[0])
            d, w = tight[0]
            out["issues"].append({
                "code": "edge-margin",
                "msg": "文字贴边：『%s』距页边仅 %.1fpt（< %.1fpt）" % (w["text"], d, MIN_EDGE_PT),
                "word": w["text"],
            })

    # 2) 脚注区：分隔线位置、正文底边、脚注文字齐不齐
    foot = out["foot"]
    foot["has"] = bool(foot_svg["has"])
    foot["svg_lines"] = len(foot_svg["lines"])
    if foot_svg["has"] and foot_svg["rule_y"] is not None:
        rule_pt = (foot_svg["rule_y"] - miny) * sy
        foot["rule_pt"] = round(rule_pt, 2)
        foot_words = [w for w in words if w["top"] >= rule_pt - 0.5]
        body_words = [w for w in words if w["top"] < rule_pt - 0.5]

        if body_words:
            worst = max(body_words, key=lambda w: w["bottom"])
            foot["body_max_bottom"] = round(worst["bottom"], 2)
            foot["gap_pt"] = round(rule_pt - worst["bottom"], 2)
            if worst["bottom"] > rule_pt - BODY_RULE_GAP_PT:
                out["issues"].append({
                    "code": "body-crosses-divider",
                    "msg": "正文压脚注区：『%s』底边 %.1fpt 贴到/越过分隔线 %.1fpt（差 %.1fpt）"
                    % (worst["text"], worst["bottom"], rule_pt, rule_pt - worst["bottom"]),
                    "word": worst["text"],
                })
        if foot_words:
            first = min(foot_words, key=lambda w: w["top"])
            low = max(foot_words, key=lambda w: w["bottom"])
            if first["top"] < rule_pt + FOOT_RULE_GAP_PT:
                out["issues"].append({
                    "code": "footnote-above-rule",
                    "msg": "脚注文字『%s』顶边 %.1fpt 压到/高于分隔线 %.1fpt" % (first["text"], first["top"], rule_pt),
                })
            if low["bottom"] > ph - MIN_EDGE_PT:
                out["issues"].append({
                    "code": "footnote-low",
                    "msg": "脚注最后一行底边 %.1fpt 距页底仅 %.1fpt（< %.1fpt）" % (low["bottom"], ph - low["bottom"], MIN_EDGE_PT),
                })
            foot_words_sorted = sorted(foot_words, key=lambda w: (round(w["top"], 1), w["x0"]))
            got = normalize_text("".join(w["text"] for w in foot_words_sorted))
            want_lines = [normalize_text(t) for t in foot_svg["lines"]]
            want = "".join(want_lines)
            foot["pdf_lines"] = len([ln for ln in want_lines if ln and ln in got])
            foot["missing"] = [t for t, n in zip(foot_svg["lines"], want_lines) if n and n not in got]
            if foot["missing"]:
                out["issues"].append({
                    "code": "footnote-missing",
                    "msg": "脚注区缺行（%d/%d 行在 PDF 中）：%s"
                    % (len(foot["missing"]), len(want_lines), "；".join(t[:24] for t in foot["missing"])),
                })
            elif got != want:
                out["issues"].append({
                    "code": "footnote-zone",
                    "msg": "脚注区文字与 SVG 脚注不完全一致（可能被遮挡/多出正文）：PDF %d 字 vs SVG %d 字" % (len(got), len(want)),
                })
        else:
            out["issues"].append({
                "code": "footnote-missing",
                "msg": "SVG 有脚注组，但 PDF 分隔线下方没有文字（脚注丢失/被遮）",
            })
    elif foot_svg["has"]:
        out["issues"].append({"code": "footnote-zone", "msg": "SVG 脚注组缺分隔线 <rect>，无法定位脚注区"})

    # 3) 文字互相遮挡：所有 word 两两比 bbox（exact intersection）
    overlaps = []
    n = len(words)
    for i in range(n):
        a = words[i]
        ax0, ay0, ax1, ay1 = a["x0"], a["top"], a["x1"], a["bottom"]
        aa = max(1e-6, (ax1 - ax0) * (ay1 - ay0))
        for j in range(i + 1, n):
            b = words[j]
            if min(ay1, b["bottom"]) - max(ay0, b["top"]) <= OVERLAP_MIN_PT:
                continue
            ix = min(ax1, b["x1"]) - max(ax0, b["x0"])
            if ix <= OVERLAP_MIN_PT:
                continue
            iy = min(ay1, b["bottom"]) - max(ay0, b["top"])
            ba = max(1e-6, (b["x1"] - b["x0"]) * (b["bottom"] - b["top"]))
            ratio = (ix * iy) / min(aa, ba)
            if ratio >= OVERLAP_MIN_RATIO:
                overlaps.append({"a": a["text"], "b": b["text"], "ix": round(ix, 2), "iy": round(iy, 2), "ratio": round(ratio, 3)})
    out["overlaps"] = overlaps
    for o in overlaps[:5]:
        out["issues"].append({
            "code": "text-overlap",
            "msg": "文字互相遮挡：『%s』×『%s』重叠 %.1f×%.1fpt（占较小文字 %.0f%%）"
            % (o["a"], o["b"], o["ix"], o["iy"], o["ratio"] * 100),
        })

    out["ok"] = len(out["issues"]) == 0
    return out


def audit_pdf(pdf_path, svg_path):
    """读取 PDF 文字层 + SVG，调 evaluate() 得体检结果。"""
    pdf_path = Path(pdf_path)
    svg_path = Path(svg_path) if svg_path else None
    res = {
        "id": pdf_path.stem, "pdf": str(pdf_path), "svg": str(svg_path) if svg_path else None,
        "ok": False, "issues": [], "page": None, "viewBox": None, "words": 0,
        "margins": None, "foot": empty_foot(), "overlaps": [],
    }
    if not svg_path or not svg_path.exists():
        res["issues"].append({"code": "svg-missing", "msg": "找不到对应 SVG（无法读 viewBox / 脚注区）：%s" % svg_path})
        return res
    vb, foot_svg = parse_svg(svg_path.read_text(encoding="utf-8"))
    if not vb or vb[2] <= 0 or vb[3] <= 0:
        res["issues"].append({"code": "svg-missing", "msg": "SVG 缺有效 viewBox：%s" % svg_path})
        return res
    res["viewBox"] = vb

    with pdfplumber.open(str(pdf_path)) as doc:
        if len(doc.pages) != 1:
            res["issues"].append({"code": "pdf-pages", "msg": "PDF 应为单页，实际 %d 页" % len(doc.pages)})
            return res
        page = doc.pages[0]
        pw, ph = float(page.width), float(page.height)
        words = page.extract_words(use_text_flow=False, keep_blank_chars=False) or []
    res["page"] = {"width": round(pw, 2), "height": round(ph, 2)}
    ev = evaluate(words, pw, ph, vb, foot_svg)
    res.update(ev)
    return res


def resolve_svg(pdf_path, svg_dir):
    stem = pdf_path.stem
    cands = []
    if svg_dir:
        cands.append(Path(svg_dir) / (stem + ".svg"))
        if stem.startswith("case-"):
            cands.append(Path(svg_dir) / (stem[len("case-"):] + ".svg"))
    cands.append(OUT_BASE / (stem + ".svg"))
    for c in cands:
        if c.exists():
            return c
    return None


def fmt_case(res):
    if res["page"] is None:
        return "✗ %s  无法读取页面" % res["id"]
    m = res["margins"] or {}
    f = res["foot"]
    head = "%-12s page=%gx%gpt words=%d margins(L%g T%g R%g B%g)" % (
        res["id"], res["page"]["width"], res["page"]["height"], res["words"],
        m.get("left", 0), m.get("top", 0), m.get("right", 0), m.get("bottom", 0),
    )
    if f["has"]:
        head += " foot=%d/%d gap=%spt" % (f["pdf_lines"], f["svg_lines"], f["gap_pt"])
    head += " overlaps=%d" % len(res["overlaps"])
    if res["ok"]:
        return "✓ " + head
    lines = ["✗ " + head]
    for it in res["issues"]:
        lines.append("    [%s] %s" % (it["code"], it["msg"]))
    return "\n".join(lines)


def self_test():
    """判定逻辑自检：合成 word 框覆盖每条 issue code。返回 (passed, failed, lines)。"""
    vb = [0, 0, 100, 100]
    W = lambda t, x0, t0, x1, b0: {"text": t, "x0": x0, "top": t0, "x1": x1, "bottom": b0}
    FN = {"has": True, "rule_y": 70.0, "lines": ["数据来源：测试"]}
    FOOT = W("数据来源：测试", 10, 75, 60, 85)
    run = lambda ws, foot=FN, pw=100, ph=100: evaluate(ws, pw, ph, vb, foot)
    codes = lambda r: [i["code"] for i in r["issues"]]

    cases = [
        ("干净页面无告警", run([W("标题", 10, 10, 60, 20), FOOT])["ok"]),
        ("超出页面 → text-overflow", "text-overflow" in codes(run([W("超长标题", -5, 10, 105, 20), FOOT]))),
        ("贴边 → edge-margin", "edge-margin" in codes(run([W("贴边", 2, 10, 40, 20), FOOT]))),
        ("正文压线 → body-crosses-divider", "body-crosses-divider" in codes(run([W("正文", 10, 10, 60, 72), FOOT]))),
        ("脚注缺字 → footnote-missing", "footnote-missing" in codes(run([W("标题", 10, 10, 60, 20), W("数据来源：", 10, 75, 60, 85)]))),
        ("脚注区多字 → footnote-zone", "footnote-zone" in codes(run([W("标题", 10, 10, 60, 20), FOOT, W("多余", 10, 90, 30, 95)]))),
        ("脚注压线 → footnote-above-rule", "footnote-above-rule" in codes(run([W("标题", 10, 10, 60, 20), W("数据来源：测试", 10, 70.1, 60, 80)]))),
        ("脚注过低 → footnote-low", "footnote-low" in codes(run([W("标题", 10, 10, 60, 20), W("数据来源：测试", 10, 85, 60, 97)]))),
        ("文字重叠 → text-overlap", "text-overlap" in codes(run([W("重叠甲", 10, 10, 70, 24), W("重叠乙", 30, 14, 90, 28), FOOT]))),
        ("页面比例不符 → page-aspect", "page-aspect" in codes(run([W("标题", 10, 10, 60, 20), FOOT], pw=100, ph=80))),
        ("无脚注组时只查溢出/重叠", run([W("标题", 10, 10, 60, 20)], foot={"has": False, "rule_y": None, "lines": []})["ok"]),
        ("文字层为空 → no-text", "no-text" in codes(run([]))),
    ]
    passed = sum(1 for _, okv in cases if okv)
    lines = ["%s %s" % ("✓" if okv else "✗", name) for name, okv in cases]
    return passed, len(cases) - passed, lines


def ensure_export(svg_path, pdf_path, refresh=False):
    svg_path, pdf_path = Path(svg_path), Path(pdf_path)
    if not refresh and pdf_path.exists() and pdf_path.stat().st_mtime >= svg_path.stat().st_mtime:
        return False
    run_export(svg_path, pdf_path.parent)
    return True


def build_fixtures(refresh=False):
    """导出 7 个用例 PDF 到 out/layout-check；再生成「固定画布塞长标题」负向样例。"""
    WORK.mkdir(parents=True, exist_ok=True)
    built = []
    for cid in CASE_IDS:
        svg = OUT_BASE / ("case-%s.svg" % cid)
        if not svg.exists():
            raise RuntimeError("缺少 %s：先跑 node scripts/make.mjs test/cases.json" % svg)
        if ensure_export(svg, WORK / ("case-%s.pdf" % cid), refresh):
            built.append(cid)

    # 负向样例：以 case-A 的真 <text> SVG 为底，把标题换成超长文本、viewBox 保持不变（模拟模板不伸缩/手工改字溢出）
    src_dir = WORK / "_src"
    src_dir.mkdir(parents=True, exist_ok=True)
    src_text_svg = src_dir / "case-A.text.svg"
    svg_a = OUT_BASE / "case-A.svg"
    if refresh or not src_text_svg.exists() or src_text_svg.stat().st_mtime < svg_a.stat().st_mtime:
        run_export(svg_a, src_dir, ["--no-png", "--no-pdf", "--no-pptx"])
    text_svg = src_text_svg.read_text(encoding="utf-8")
    if TITLE_ORIG not in text_svg:
        raise RuntimeError("case-A.text.svg 里找不到原标题「%s」，无法构造长标题负向样例" % TITLE_ORIG)
    overflow_svg = WORK / "case-OVERFLOW.svg"
    overflow_svg.write_text(text_svg.replace(TITLE_ORIG, LONG_TITLE, 1), encoding="utf-8")
    ensure_export(overflow_svg, WORK / "case-OVERFLOW.pdf", refresh=True)
    return built


def run_acceptance(args):
    sp, sf, slines = self_test()
    print("=== 判定逻辑自检：%d/%d ===" % (sp, sp + sf))
    for ln in slines:
        print("  " + ln)
    if sf:
        print("\n自检未通过，停止验收")
        return 1

    built = build_fixtures(refresh=args.refresh)
    if built:
        print("\n已重导 PDF：%s" % ", ".join(built))
    results = []
    print("\n=== 布局体检：7 个用例（pdfplumber 文字层 bbox vs viewBox / 脚注区） ===")
    for cid in CASE_IDS:
        svg = OUT_BASE / ("case-%s.svg" % cid)
        res = audit_pdf(WORK / ("case-%s.pdf" % cid), svg)
        results.append(res)
        print(fmt_case(res))

    print("\n=== 负向：固定画布塞超长标题（应报 text-overflow） ===")
    over = audit_pdf(WORK / "case-OVERFLOW.pdf", WORK / "case-OVERFLOW.svg")
    over_codes = [it["code"] for it in over["issues"]]
    over_pass = (not over["ok"]) and ("text-overflow" in over_codes)
    if over_pass:
        print("✓ 长标题负向按预期报溢出 —— %s" % "；".join(it["msg"] for it in over["issues"] if it["code"] == "text-overflow"))
    else:
        print("✗ 长标题负向没有报 text-overflow（issues=%s）" % (over_codes or "无"))

    passed = sum(1 for r in results if r["ok"])
    total_ok = all(r["ok"] for r in results) and over_pass
    print("\n%s（%d/%d 用例通过%s）" % (
        "布局体检验收全部通过" if total_ok else "布局体检未通过",
        passed, len(results), "；长标题负向已报溢出" if over_pass else "；长标题负向未报溢出",
    ))

    report_txt = WORK / "report.txt"
    report_lines = ["layout check report  %s" % time.strftime("%Y-%m-%d %H:%M:%S"), ""]
    for r in results:
        report_lines.append(fmt_case(r))
    report_lines.append("")
    report_lines.append("[negative long-title] " + ("PASS" if over_pass else "FAIL") + " codes=" + ",".join(over_codes))
    for it in over["issues"]:
        report_lines.append("  [%s] %s" % (it["code"], it["msg"]))
    report_txt.write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    print("报告：%s" % report_txt)

    if args.json:
        payload = {"ok": total_ok, "selfTest": {"passed": sp, "failed": sf}, "cases": results, "negative": {**over, "expected": "text-overflow", "pass": over_pass}}
        Path(args.json).write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        print("JSON：%s" % args.json)
    return 0 if total_ok else 1


def run_self_test():
    sp, sf, lines = self_test()
    for ln in lines:
        print("  " + ln)
    print("\n判定逻辑自检 %d/%d 通过" % (sp, sp + sf))
    return 0 if sf == 0 else 1


def run_audit(args):
    d = Path(args.audit)
    pdfs = sorted(list(d.glob("*.pdf")))
    if not pdfs:
        print("没有找到 PDF：%s" % d)
        return 2
    results = []
    for pdf in pdfs:
        svg = resolve_svg(pdf, Path(args.svg_dir) if args.svg_dir else None)
        res = audit_pdf(pdf, svg)
        results.append(res)
        print(fmt_case(res))
    all_ok = all(r["ok"] for r in results)
    print("\n%s（%d/%d 通过）" % ("布局体检通过" if all_ok else "布局体检有未通过项", sum(1 for r in results if r["ok"]), len(results)))
    if args.json:
        Path(args.json).write_text(json.dumps({"ok": all_ok, "cases": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if all_ok else 1


def main():
    ap = argparse.ArgumentParser(description="P2-7 文字溢出 / 遮挡体检（PDF 文字层 bbox）")
    ap.add_argument("--refresh", action="store_true", help="强制重新导出 PDF（默认缺/过期才导）")
    ap.add_argument("--self-test", action="store_true", help="只跑判定逻辑自检（不导出）")
    ap.add_argument("--audit", metavar="DIR", help="只体检已有 PDF 目录（不导出）")
    ap.add_argument("--svg-dir", metavar="DIR", help="--audit 时对应 SVG 所在目录（默认同名目录 / out/）")
    ap.add_argument("--json", metavar="PATH", help="把结构化结果写成 JSON")
    args = ap.parse_args()
    if args.self_test:
        return run_self_test()
    if args.audit:
        return run_audit(args)
    try:
        return run_acceptance(args)
    except Exception as exc:
        print("布局体检失败：%s" % exc)
        return 1


if __name__ == "__main__":
    sys.exit(main())
