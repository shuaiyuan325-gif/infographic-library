// 导出层：
//  1) foToText(svg)  把引擎输出的 <foreignObject>+HTML span 文字转成真 <text>（可编辑、PPT/Figma/Illustrator 可认）
//  2) exportFiles()  用 Chrome headless 输出 PNG / PDF（经 ASCII 临时目录，规避本机「中文路径 chrome 静默失败」的坑）
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, copyFileSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fixPdfToUnicodeBuffer } from './pdf-text.mjs';

/* ----------------------------- foreignObject → text ----------------------------- */

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const XML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

// 中文正文基线（相对 line box 顶部）：half-leading + ascent(0.86em)
const ASCENT = 0.86;

export function decodeEntities(s) {
  return String(s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[e] ?? m;
  });
}

const escText = (s) => String(s).replace(/[&<>"]/g, (c) => XML_ENTITIES[c] ?? c);
const fmt = (n) => (Math.round(n * 100) / 100).toString();

function parseStyle(str) {
  const o = {};
  for (const part of String(str).split(';')) {
    const i = part.indexOf(':');
    if (i > 0) o[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return o;
}

function attrOf(attrs, name) {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`));
  return m ? m[1] : null;
}

/** 估算字符宽度（单位 em）：CJK/全角 1em，ASCII 按常见无衬线字体近似（I/i/l 等窄字单独收窄，避免误折行） */
export function charWidth(ch) {
  const cp = ch.codePointAt(0);
  if (cp >= 0x2e80 || (cp >= 0x3000 && cp <= 0x303f) || (cp >= 0xff00 && cp <= 0xffef)) return 1.0;
  if (ch === ' ') return 0.28;
  if (cp >= 0x41 && cp <= 0x5a) {
    if (ch === 'I') return 0.28;
    if (ch === 'J') return 0.5;
    if (ch === 'M') return 0.83;
    if (ch === 'W') return 0.94;
    return 0.64;
  }
  if (cp >= 0x30 && cp <= 0x39) return 0.556;
  if (cp >= 0x61 && cp <= 0x7a) {
    if ('ilj'.includes(ch)) return 0.22;
    if ('mw'.includes(ch)) return 0.78;
    if ('rtf'.includes(ch)) return 0.3;
    return 0.52;
  }
  if ('.,:;\'|!'.includes(ch)) return 0.28;
  if ('-()[]/'.includes(ch)) return 0.33;
  if ('%'.includes(ch)) return 0.89;
  if ('&'.includes(ch)) return 0.67;
  return 0.55;
}

export function tokenize(line) {
  const out = [];
  let word = '';
  const flush = () => { if (word) { out.push({ s: word, w: [...word].reduce((a, c) => a + charWidth(c), 0) }); word = ''; } };
  for (const ch of line) {
    const cp = ch.codePointAt(0);
    const asciiPrintable = cp >= 0x21 && cp <= 0x7e && ch !== ' ';
    if (asciiPrintable) { word += ch; continue; }
    flush();
    if (ch === ' ' || ch === '\t') out.push({ s: ' ', w: 0.32 });
    else out.push({ s: ch, w: charWidth(ch) });
  }
  flush();
  return out;
}

/** 按可用宽度（em）折行；CJK 任意断行，ASCII 词整体不拆（超长才硬拆） */
export function wrapText(text, maxEm) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    if (!para.trim()) { lines.push(''); continue; }
    const tokens = tokenize(para);
    let line = '', lineW = 0;
    for (const tk of tokens) {
      if (tk.s === ' ') {
        if (line && lineW + tk.w <= maxEm) { line += ' '; lineW += tk.w; }
        continue;
      }
      if (line && lineW + tk.w > maxEm) { lines.push(line.replace(/\s+$/, '')); line = ''; lineW = 0; }
      if (tk.w > maxEm) {
        for (const ch of tk.s) {
          const cw = charWidth(ch);
          if (line && lineW + cw > maxEm) { lines.push(line); line = ''; lineW = 0; }
          line += ch; lineW += cw;
        }
      } else { line += tk.s; lineW += tk.w; }
    }
    lines.push(line.replace(/\s+$/, ''));
  }
  return lines.length ? lines : [''];
}

function convertFo(attrStr, inner, stats) {
  const x = parseFloat(attrOf(attrStr, 'x')) || 0;
  const y = parseFloat(attrOf(attrStr, 'y')) || 0;
  const w = parseFloat(attrOf(attrStr, 'width')) || 0;
  const h = parseFloat(attrOf(attrStr, 'height')) || 0;

  // 合并 inner 中全部 style="..."（内层覆盖外层），避免嵌套 div+span 时丢字号/颜色
  const st = {};
  for (const sm of inner.matchAll(/style="([^"]*)"/g)) {
    Object.assign(st, parseStyle(sm[1]));
  }

  // HTML → 纯文本：<br> / </div> / </p> 视为换行
  let raw = inner
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  raw = decodeEntities(raw).replace(/\r\n?/g, '\n');
  const text = raw.replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
  if (!text) return '';

  const fontSize = parseFloat(st['font-size']) || 14;
  const lhRaw = String(st['line-height'] || '').trim();
  const lhNum = parseFloat(lhRaw);
  const lineHeight = Number.isFinite(lhNum) && lhNum > 0
    ? (/px$/i.test(lhRaw) ? lhNum : lhNum * fontSize)
    : 1.4 * fontSize;
  const color = st.color || '#262626';
  const fontFamily = st['font-family'] ? st['font-family'].replace(/^['"]|['"]$/g, '') : '';
  const fontWeight = st['font-weight'] && st['font-weight'] !== 'normal' ? st['font-weight'] : '';
  const fontStyle = st['font-style'] && st['font-style'] !== 'normal' ? st['font-style'] : '';
  const letterSpacing = st['letter-spacing'] && st['letter-spacing'] !== 'normal' ? st['letter-spacing'] : '';

  const ta = st['text-align'] || '';
  const jc = st['justify-content'] || '';
  const anchor = /center/.test(ta) || /center/.test(jc) ? 'middle' : /right|\bend\b/.test(ta) || /flex-end/.test(jc) ? 'end' : 'start';
  const vAlign = st['align-items'] || st['align-content'] || '';
  const vCenter = /center/.test(vAlign);
  const vEnd = /flex-end|\bend\b/.test(vAlign);

  // 折行阈值给 4% 余量：估算宽度略大于实际字体，避免把「刚好放下」的一行拆成两行
  const limitEm = w > 0 ? Math.max(1, w / fontSize) * 1.04 + 0.05 : Infinity;
  const lines = wrapText(text, limitEm);
  if (lines.length > 1) stats.multiline++;
  const wrappedMoreThanOriginal = lines.length > text.split('\n').length;
  if (wrappedMoreThanOriginal) stats.wrapped++;

  const totalH = lines.length * lineHeight;
  const top = vCenter ? y + (h - totalH) / 2 : vEnd ? y + Math.max(0, h - totalH) : y;
  const baseline0 = top + (lineHeight - fontSize) / 2 + fontSize * ASCENT;
  const tx = anchor === 'middle' ? x + w / 2 : anchor === 'end' ? x + w : x;

  const attrs = [
    `x="${fmt(tx)}"`,
    `y="${fmt(baseline0)}"`,
    `fill="${escText(color)}"`,
    `font-size="${fmt(fontSize)}"`,
    fontFamily ? `font-family="${escText(fontFamily)}"` : '',
    fontWeight ? `font-weight="${escText(fontWeight)}"` : '',
    fontStyle ? `font-style="${escText(fontStyle)}"` : '',
    letterSpacing ? `letter-spacing="${escText(letterSpacing)}"` : '',
    anchor !== 'start' ? `text-anchor="${anchor}"` : '',
  ].filter(Boolean).join(' ');

  let el;
  if (lines.length === 1) {
    el = `<text ${attrs}>${escText(lines[0])}</text>`;
  } else {
    const spans = lines
      .map((l, i) => `<tspan x="${fmt(tx)}"${i === 0 ? '' : ` dy="${fmt(lineHeight)}"`}>${escText(l) || ' '}</tspan>`)
      .join('');
    el = `<text ${attrs}>${spans}</text>`;
  }
  return el;
}

/**
 * 把 SVG 里的 foreignObject 全部换成真 <text>。
 * @returns {{svg:string, stats:{total:number, converted:number, multiline:number, wrapped:number, leftover:number, warnings:string[]}}}
 */
export function foToText(svg) {
  const stats = { total: 0, converted: 0, multiline: 0, wrapped: 0, warnings: [] };
  const out = svg.replace(/<foreignObject\b([^>]*)>([\s\S]*?)<\/foreignObject>/g, (m, attrStr, inner) => {
    stats.total++;
    try {
      const el = convertFo(attrStr, inner, stats);
      stats.converted++;
      return el;
    } catch (e) {
      stats.warnings.push(e.message);
      return m;
    }
  });
  const leftover = (out.match(/<foreignObject\b/g) || []).length;
  return { svg: out, stats: { ...stats, leftover } };
}

/* --------------------------------- Chrome --------------------------------- */

const CHROME_CANDIDATES = () => [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : '',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

export function findChrome() {
  return CHROME_CANDIDATES().find((p) => existsSync(p)) || null;
}

export function parseViewBox(viewBox) {
  const parts = String(viewBox || '').trim().split(/[\s,]+/).map(Number);
  const [minx, miny, w, h] = parts.length === 4 && parts.every(Number.isFinite) ? parts : [0, 0, 1200, 800];
  return { minx, miny, w, h };
}

function runChrome(args, { timeout = 90000 } = {}) {
  const bin = findChrome();
  if (!bin) throw new Error('找不到 Chrome/Edge：请设置环境变量 CHROME_PATH 指向 chrome.exe');
  const r = spawnSync(bin, args, { encoding: 'utf8', timeout, windowsHide: true });
  if (r.error) throw new Error(`Chrome 调用失败：${r.error.message}`);
  if (r.status !== 0) throw new Error(`Chrome 退出码 ${r.status}：${(r.stderr || '').trim().slice(0, 400)}`);
  return r;
}

function pageHtml(svg, { w, h, bg, fontFace = '' }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFace ? `${fontFace}\n` : ''}@page{size:${w}px ${h}px;margin:0}
html,body{margin:0;padding:0;background:${bg}}
svg{display:block;width:${w}px;height:${h}px}
</style></head><body>${svg}</body></html>`;
}

/**
 * 导出：写 <outBase>.text.svg（真 text）+ <outBase>.png + <outBase>.pdf
 * PNG / PDF 都由转换后的 SVG 渲染（所见即所改，保证两者一致）。
 * fontFace：自定义字体的 @font-face CSS（含 base64 data URI），注入打印页，保证截图/PDF 用文档字体
 *   （不依赖系统是否装了该字体）。
 */
export function exportFiles({ svg, viewBox, outBase, bg = '#FFFFFF', scale = 2, formats = ['svg', 'png', 'pdf'], convert = true, fontFace = '', fixPdfText = true }) {
  const dir = dirname(outBase);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const { minx, miny, w, h } = parseViewBox(viewBox);
  const { svg: editable, stats } = convert ? foToText(svg) : { svg, stats: { total: 0, converted: 0, multiline: 0, wrapped: 0, leftover: 0, warnings: [] } };
  const files = {};
  const warnings = [...stats.warnings];
  let pdfTextFix = null;

  if (formats.includes('svg')) {
    files.svgText = `${outBase}.text.svg`;
    writeFileSync(files.svgText, editable, 'utf8');
  }

  const needRaster = formats.includes('png') || formats.includes('pdf');
  if (needRaster) {
    // 关键：Chrome headless 对含中文的路径会静默失败 → 一律在纯 ASCII 的临时目录里干活
    const tmp = mkdtempSync(join(tmpdir(), 'wb-ig-export-'));
    try {
      const htmlPath = join(tmp, 'page.html');
      writeFileSync(htmlPath, pageHtml(editable, { w, h, bg, fontFace }), 'utf8');
      const url = 'file:///' + htmlPath.replace(/\\/g, '/');
      const common = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox', '--disable-extensions', '--virtual-time-budget=2000'];

      if (formats.includes('png')) {
        const pngTmp = join(tmp, 'shot.png');
        const W = Math.max(1, Math.ceil(w));
        const H = Math.max(1, Math.ceil(h));
        runChrome([...common, `--force-device-scale-factor=${scale}`, `--window-size=${W},${H}`, `--screenshot=${pngTmp}`, url]);
        if (!existsSync(pngTmp)) throw new Error('Chrome 没有产出 PNG（截图失败）');
        files.png = `${outBase}.png`;
        copyFileSync(pngTmp, files.png);
      }

      if (formats.includes('pdf')) {
        const pdfTmp = join(tmp, 'print.pdf');
        runChrome([...common, '--no-pdf-header-footer', `--print-to-pdf=${pdfTmp}`, url]);
        if (!existsSync(pdfTmp)) throw new Error('Chrome 没有产出 PDF（打印失败）');
        files.pdf = `${outBase}.pdf`;
        copyFileSync(pdfTmp, files.pdf);
        // 修 Chrome ToUnicode 兼容字（金→U+2FA6 部首等），让 PDF 文字可按原字搜索；只改字符映射表，不动字形
        if (fixPdfText) {
          const fixed = fixPdfToUnicodeBuffer(readFileSync(files.pdf));
          if (fixed.changed) writeFileSync(files.pdf, fixed.buffer);
          pdfTextFix = { changed: fixed.changed, maps: fixed.maps, fixes: fixed.fixes, skipped: fixed.skipped };
        }
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  return { files, stats, viewBox: { minx, miny, w, h }, ...(pdfTextFix ? { pdfTextFix } : {}) };
}

/** 从已有 SVG 文件导出（CLI 用）：outBase 默认 = 去掉 .svg 后缀 */
export function exportFromSvgFile(svgPath, { outBase, ...rest } = {}) {
  const raw = readFileSync(svgPath, 'utf8');
  const viewBox = (raw.match(/viewBox="([^"]+)"/) || [])[1] || '';
  return exportFiles({ svg: raw, viewBox, outBase: outBase || svgPath.replace(/\.svg$/i, ''), ...rest });
}

export function isDirectory(p) {
  try { return existsSync(p) && statSync(p).isDirectory(); } catch { return false; }
}
