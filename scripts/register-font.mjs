#!/usr/bin/env node
// 自定义字体注册：读 TTF/OTF/WOFF/TTC → 生成 measury 可用的字体度量 JSON → 写回 style.json
// 为什么必须做：主题里直接写 font-family 但引擎没有该字体的度量时会退回默认度量，导致标题截断、副标题错位（已实测）。
//
// 用法：
//   node scripts/register-font.mjs <字体文件> [--bold <粗体文件>] [--family "CSS字体名"] [--wght 400]
//        [--ps <TTC内PostScript名>] [--write] [--style <style.json路径>]
//   node scripts/register-font.mjs --show [--style <path>]    查看当前字体配置
//   node scripts/register-font.mjs --reset [--style <path>]   恢复内置字体（清空 fontFamily/fontFile/fontMetrics）
// 说明：
//   --family 不填时默认用字体自身 familyName（如 DengXian / "Noto Sans SC"），它会被写进 theme 的 font-family。
//   --write 写入 style.json：fontFamily、fontFile、fontMetrics（+ fontBoldFile、fontMetricsBold），
//           并清理互相矛盾的旧字段。不加 --write 只生成度量文件并打印 JSON（不改 style.json）。
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, basename, resolve, extname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const METRICS_DIR = join(ROOT, 'lib/font-metrics');
const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const flag = (n, def = null) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const stylePath = resolve(flag('style', join(ROOT, 'style.json')));
const readStyle = () => JSON.parse(readFileSync(stylePath, 'utf8'));
const writeStyle = (obj) => writeFileSync(stylePath, JSON.stringify(obj, null, 2) + '\n', 'utf8');

const FONT_FIELDS = ['fontFamily', 'fontFile', 'fontMetrics', 'fontBoldFile', 'fontMetricsBold', 'fontDisplayName'];

function show() {
  const st = readStyle();
  const out = { stylePath, fontFamily: st.fontFamily || '', fontFile: st.fontFile || '', fontMetrics: st.fontMetrics || '', fontBoldFile: st.fontBoldFile || '', fontMetricsBold: st.fontMetricsBold || '' };
  const chk = (p) => (p ? { exists: existsSync(isAbsolute(p) ? p : join(ROOT, p)), size: existsSync(isAbsolute(p) ? p : join(ROOT, p)) ? statSync(isAbsolute(p) ? p : join(ROOT, p)).size : 0 } : null);
  out.checks = {
    fontFile: chk(out.fontFile),
    fontMetrics: chk(out.fontMetrics),
    fontBoldFile: chk(out.fontBoldFile),
    fontMetricsBold: chk(out.fontMetricsBold),
  };
  if (!out.fontFamily) out.mode = '内置字体 Alibaba PuHuiTi（度量已注册，不截断）';
  else if (!out.fontMetrics) out.warning = '⚠ 配了 fontFamily 但没有 fontMetrics：渲染会报错，请重跑 register-font.mjs --write';
  else out.mode = `自定义字体 ${out.fontFamily}`;
  console.log(JSON.stringify(out, null, 2));
}

function reset() {
  const st = readStyle();
  for (const k of FONT_FIELDS) delete st[k];
  st.fontFamily = '';
  writeStyle(st);
  console.log(JSON.stringify({ ok: true, stylePath, mode: '已恢复内置字体 Alibaba PuHuiTi（fontFamily 清空）' }, null, 2));
}

function openFont(file, { ps = null, wght = null } = {}) {
  const fp = resolve(file);
  if (!existsSync(fp)) throw new Error(`字体文件不存在：${fp}`);
  let font = fontkit.openSync(fp);
  if (font.fonts) {
    // TrueType Collection (.ttc)
    const names = font.fonts.map((f) => f.postscriptName);
    if (ps) {
      const pick = font.fonts.find((f) => f.postscriptName === ps || f.familyName === ps || f.postscriptName.toLowerCase() === ps.toLowerCase());
      if (!pick) throw new Error(`TTC 里没有 ${ps}（可用：${names.join(', ')}）`);
      font = pick;
    } else {
      font = font.fonts[0];
    }
  }
  if (wght && font.variationAxes && Object.keys(font.variationAxes).length) {
    font = font.getVariation({ wght: Number(wght) });
  }
  return { font, fp };
}

function buildMetrics(font, fp, { weight = 400, cssFamily = '', wght = null } = {}) {
  const unitsPerEm = font.unitsPerEm;
  const glyphs = {};
  let count = 0;
  for (const cp of font.characterSet || []) {
    if (cp > 0x10ffff) continue;
    let ch;
    try { ch = String.fromCodePoint(cp); } catch { continue; }
    const g = font.glyphForCodePoint(cp);
    const adv = g?.advanceWidth;
    if (typeof adv !== 'number' || !Number.isFinite(adv)) continue;
    glyphs[ch] = Math.round(adv);
    count++;
  }
  const hasCjk = glyphs['中'] !== undefined;
  const defaultWidth = glyphs['中'] ?? glyphs['A'] ?? Math.round(unitsPerEm / 2);
  return {
    _meta: {
      source: fp,
      postscriptName: font.postscriptName || '',
      familyName: font.familyName || '',
      subfamily: font.subfamilyName || '',
      weight,
      wght: wght ? Number(wght) : null,
      hasCJK: hasCjk,
      generatedBy: 'scripts/register-font.mjs',
      note: 'measury 字体度量（unitsPerEm/ascender/descender + 每字符 advance width）。由 scripts/register-font.mjs 生成，勿手改。',
    },
    fontFamily: cssFamily,
    _familyName: font.familyName || '',
    _postscriptName: font.postscriptName || '',
    fontWeight: weight,
    fontStyle: 'normal',
    unitsPerEm,
    metrics: { ascender: font.ascent, descender: font.descent, lineGap: font.lineGap || 0 },
    defaultWidth,
    glyphCount: count,
    glyphs,
  };
}

function slugify(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'font';
}

function main() {
  if (has('show')) return show();
  if (has('reset')) return reset();

  const valued = new Set(['--bold', '--family', '--wght', '--ps', '--style']);
  const input = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
  if (!input) {
    console.error('用法：node scripts/register-font.mjs <字体文件.ttf|otf|woff|ttc> [--bold <粗体文件>] [--family "CSS字体名"] [--wght 400] [--ps <TTC内PS名>] [--write] [--style <path>]');
    console.error('      node scripts/register-font.mjs --show | --reset');
    process.exit(1);
  }

  const wght = flag('wght', null);
  const ps = flag('ps', null);
  const { font, fp } = openFont(input, { ps, wght });
  const cssFamily = (flag('family', null) || font.familyName || font.postscriptName || basename(fp, extname(fp))).trim();
  if (!existsSync(METRICS_DIR)) mkdirSync(METRICS_DIR, { recursive: true });
  const slug = slugify(font.postscriptName || font.familyName || basename(fp, extname(fp)));

  const reg = buildMetrics(font, fp, { weight: 400, cssFamily, wght });
  const regPath = join(METRICS_DIR, `${slug}-400.json`);
  writeFileSync(regPath, JSON.stringify(reg), 'utf8');
  const metricsRel = `lib/font-metrics/${slug}-400.json`;
  const out = {
    fontFamily: cssFamily,
    font: { file: fp, postscriptName: font.postscriptName, familyName: font.familyName, subfamily: font.subfamilyName, unitsPerEm: font.unitsPerEm, ascender: font.ascent, descender: font.descent, lineGap: font.lineGap || 0, variable: wght ? `wght=${wght}` : undefined },
    metrics: { regular: { path: metricsRel, glyphs: reg.glyphCount, hasCJK: reg._meta.hasCJK, bytes: statSync(regPath).size } },
  };

  let bold = null;
  const boldInput = flag('bold', null);
  if (boldInput) {
    const { font: bf, fp: bfp } = openFont(boldInput, {});
    const bm = buildMetrics(bf, bfp, { weight: 700, cssFamily, wght: null });
    const bpath = join(METRICS_DIR, `${slug}-700.json`);
    writeFileSync(bpath, JSON.stringify(bm), 'utf8');
    bold = { file: bfp, path: `lib/font-metrics/${slug}-700.json`, glyphs: bm.glyphCount };
    out.metrics.bold = { path: bold.path, glyphs: bm.glyphCount, hasCJK: bm._meta.hasCJK, bytes: statSync(bpath).size };
  }

  if (has('write')) {
    const st = readStyle();
    for (const k of FONT_FIELDS) delete st[k];
    st.fontFamily = cssFamily;
    st.fontFile = fp;
    st.fontMetrics = metricsRel;
    st.fontDisplayName = font.familyName || cssFamily;
    if (bold) {
      st.fontBoldFile = bold.file;
      st.fontMetricsBold = bold.path;
    }
    writeStyle(st);
    out.writtenTo = stylePath;
    out.style = { fontFamily: st.fontFamily, fontFile: st.fontFile, fontMetrics: st.fontMetrics, ...(bold ? { fontBoldFile: st.fontBoldFile, fontMetricsBold: st.fontMetricsBold } : {}) };
  } else {
    out.hint = '未写 style.json（加 --write 生效）；可先用 make.mjs 的默认字体渲染确认无误再写';
  }
  if (!reg._meta.hasCJK) out.warning = '该字体不含中文字形（无「中」），中文会回退到系统字体，度量可能不准';
  console.log(JSON.stringify(out, null, 2));
}

main();
