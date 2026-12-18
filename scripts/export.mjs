#!/usr/bin/env node
// 导出 CLI：把一个引擎输出的 SVG 转成 真text.svg + PNG + PDF + PPTX（原生文本框）
// 用法：node scripts/export.mjs <svg 文件> [--out <目录或基名>] [--scale 2] [--bg #FFFFFF] [--no-pdf] [--no-png] [--no-svg] [--no-pptx] [--no-font] [--no-pdf-fix] [--font-family <PPT 字体名>] [--title <标题>] [--notes <备注>]
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { exportFromSvgFile, isDirectory } from '../lib/export.mjs';
import { exportPptx } from '../lib/pptx.mjs';
import { loadStyle } from '../lib/render.mjs';
import { fontFaceCss } from '../lib/fonts.mjs';
import { loadProfile } from '../lib/profiles.mjs';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const has = (name) => args.includes(`--${name}`);

const valuedFlags = new Set(['--out', '--scale', '--bg', '--style', '--font-family', '--title', '--notes', '--slide-layout', '--profile']);
const input = args.find((a, i) => !a.startsWith('--') && !valuedFlags.has(args[i - 1] || ''));
if (!input || !existsSync(input)) {
  console.error('用法：node scripts/export.mjs <svg 文件> [--out <目录或基名>] [--scale 2] [--bg #FFFFFF] [--no-pdf] [--no-png] [--no-svg] [--no-pptx] [--no-font] [--no-pdf-fix] [--title <标题>] [--notes <备注>]');
  process.exit(1);
}

const svgPath = resolve(input);
let outBase;
const outArg = flag('out', null);
if (outArg && outArg !== true) {
  const o = resolve(outArg);
  const looksLikeSvg = /\.svg$/i.test(o) || (existsSync(o) && !isDirectory(o));
  if (looksLikeSvg) {
    outBase = o.replace(/\.svg$/i, '');
  } else {
    if (!existsSync(o)) mkdirSync(o, { recursive: true });
    outBase = join(o, basename(svgPath).replace(/\.svg$/i, ''));
  }
} else {
  outBase = svgPath.replace(/\.svg$/i, '');
}

const formats = [];
if (!has('no-svg')) formats.push('svg');
if (!has('no-png')) formats.push('png');
if (!has('no-pdf')) formats.push('pdf');

const scale = Number(flag('scale', 2)) || 2;
const bg = flag('bg', '#FFFFFF');

// 自定义字体：style.json（或 --style）里配了 fontFile 就注入 @font-face（base64），保证 PNG/PDF 用文档字体而非系统回退字体
let fontFace = '';
let fontInfo = null;
let styleFamily = '';
if (!has('no-font')) {
  try {
    const st = loadStyle({ stylePath: flag('style', null) || undefined });
    styleFamily = st.fontFamily || '';
    if (st.fontFamily && st.fontFile) {
      fontFace = fontFaceCss(st, { embed: true });
      fontInfo = { family: st.fontFamily, embedded: !!fontFace };
    }
  } catch (e) {
    console.error('提示：读取字体配置失败，按无自定义字体导出：' + e.message);
  }
}

try {
  const r = exportFromSvgFile(svgPath, { outBase, scale, bg, formats, fontFace, fixPdfText: !has('no-pdf-fix') });
  const out = { input: svgPath, outBase, formats, font: fontInfo, files: r.files, stats: r.stats, viewBox: r.viewBox, ...(r.pdfTextFix ? { pdfTextFix: r.pdfTextFix } : {}) };

  // PPTX（P2-3）：文字 → 原生文本框；图形 → 高倍底图（支持 auto 与 16:9 标准安全版心）
  if (!has('no-pptx')) {
    const profName = flag('profile', null);
    const prof = profName && profName !== true ? loadProfile(profName) : null;
    const slideLayout = flag('slide-layout', null) || prof?.pptx?.layout || 'auto';
    const raw = readFileSync(svgPath, 'utf8');
    const vb = (raw.match(/viewBox="([^"]+)"/) || [])[1] || `${r.viewBox.minx} ${r.viewBox.miny} ${r.viewBox.w} ${r.viewBox.h}`;
    const pptxFile = `${outBase}.pptx`;
    const pr = await exportPptx({
      svg: raw,
      viewBox: vb,
      outFile: pptxFile,
      bg,
      fontFace,
      fontFamily: flag('font-family', null) || styleFamily,
      scale: Math.max(2, scale + 1),
      title: flag('title', null) || basename(svgPath).replace(/\.svg$/i, ''),
      notes: flag('notes', null) || '',
      layout: slideLayout,
      safeArea: prof?.pptx?.safeArea || null,
    });
    out.files.pptx = pptxFile;
    out.pptx = { slide: pr.slide, textCount: pr.textCount, lines: pr.lines, image: pr.image, warnings: pr.warnings };
  }
  console.log(JSON.stringify(out, null, 2));
} catch (e) {
  console.error('导出失败：' + e.message);
  process.exit(1);
}
