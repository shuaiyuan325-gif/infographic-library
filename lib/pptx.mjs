// 导出层 P2-3：SVG → PPTX（混合方案）
//  1) 文字：.text.svg 里的真 <text> → PowerPoint **原生文本框**（可改字、字号、颜色、位置；不会被截图糊掉）
//  2) 图形/图标/色块/脚注分隔线：把 <text> 摘掉后的 SVG 用 Chrome 渲成高倍底图 → 铺满整页（视觉 100% 与 PNG 一致）
// 为什么不是「每个形状都映射成 PPT 形状」：276 个模板的几何、渐变、图标千差万别，逐形状映射保真度不可控；
// 混合方案保证高频诉求「在 PPT 里改字」100% 原生可编辑，同时版式不走样。想改形状/配色请回 make.mjs 重渲染。
//
// 解析要点：引擎把文字放在嵌套 <g transform="translate(x,y)"> 里，必须累计祖先 transform；引擎自己偶尔吐出
// translate(x, NaN)（如 chart-* 传了 "38%" 字符串），浏览器会忽略整条非法 transform → 这里同样按「忽略」处理并告警。
import PptxGenJS from 'pptxgenjs';
import { readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { foToText, parseViewBox, exportFiles, charWidth, decodeEntities } from './export.mjs';

/* ------------------------------- 2D 矩阵 ------------------------------- */

const IDENTITY = [1, 0, 0, 1, 0, 0];

function mul(p, c) {
  return [
    p[0] * c[0] + p[2] * c[1],
    p[1] * c[0] + p[3] * c[1],
    p[0] * c[2] + p[2] * c[3],
    p[1] * c[2] + p[3] * c[3],
    p[0] * c[4] + p[2] * c[5] + p[4],
    p[1] * c[4] + p[3] * c[5] + p[5],
  ];
}

function apply(m, x, y) {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/**
 * 解析 transform 属性（可多个函数连写）。返回 { m, warnings }；非法（含 NaN / 不支持）按浏览器行为忽略该 attr。
 */
export function parseTransform(str) {
  const warnings = [];
  if (!str || !str.trim()) return { m: IDENTITY.slice(), warnings };
  let m = IDENTITY.slice();
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let mm;
  while ((mm = re.exec(str))) {
    const name = mm[1];
    const args = mm[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (!args.length || args.some((n) => !Number.isFinite(n))) {
      return { m: IDENTITY.slice(), warnings: [`非法 transform「${str.trim()}」（含 NaN），按浏览器行为忽略`] };
    }
    let local;
    if (name === 'translate') local = [1, 0, 0, 1, args[0], args[1] ?? 0];
    else if (name === 'scale') local = [args[0], 0, 0, args[1] ?? args[0], 0, 0];
    else if (name === 'matrix' && args.length >= 6) local = args.slice(0, 6);
    else if (name === 'rotate') {
      const a = (args[0] * Math.PI) / 180;
      const cx = args[1] ?? 0;
      const cy = args[2] ?? 0;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      local = mul(mul([1, 0, 0, 1, cx, cy], [cos, sin, -sin, cos, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
      if (Math.abs(args[0] % 360) > 0.01) warnings.push('文字祖先带 rotate，PPTX 文本框只保位置不保旋转');
    } else {
      warnings.push(`不支持 transform「${name}」，已忽略`);
      continue;
    }
    m = mul(m, local);
  }
  return { m, warnings };
}

/* ------------------------------- 文本解析 ------------------------------- */

function parseAttrs(s) {
  const o = {};
  for (const m of String(s).matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    o[m[1]] = m[2] !== undefined ? m[2] : m[3];
  }
  return o;
}

const numOr = (v, def) => {
  if (v === undefined || v === null || v === '') return def;
  const n = Number(String(v).replace(/px$/i, '').trim());
  return Number.isFinite(n) ? n : NaN;
};

const cleanText = (s) => decodeEntities(String(s).replace(/<[^>]*>/g, '')).replace(/[\t\r\n ]+/g, ' ');

export function measurePx(text, fontSize, letterSpacing = 0) {
  let w = 0;
  let n = 0;
  for (const ch of String(text)) {
    w += charWidth(ch) * fontSize + letterSpacing;
    n++;
  }
  return Math.max(0, w - (n ? letterSpacing : 0));
}

/**
 * 扫描 SVG 里的 <text>（已 foToText 后的真文字），累计 <g transform> 得绝对坐标。
 * @returns {{x:number,y:number,fontSize:number,anchor:'left'|'center'|'right',bold:boolean,italic:boolean,
 *            letterSpacing:number,color:string,lines:string[],baseline:number,lineHeight:number,
 *            boxW:number|null,boxH:number|null,warnings:string[]}[]}  坐标均为 SVG 用户单位（含 viewBox 原点）
 */
export function collectSvgTexts(editableSvg) {
  const out = [];
  const warnings = [];
  const stack = []; // [{ tag, m }]
  const tagRe = /<\/?([a-zA-Z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  const skipDepth = { defs: 0, symbol: 0, mask: 0, clipPath: 0, pattern: 0, marker: 0, style: 0, title: 0, desc: 0 };
  let m;
  while ((m = tagRe.exec(editableSvg))) {
    const raw = m[0];
    const closing = raw[1] === '/';
    const tag = m[1];
    const attrStr = m[2] || '';
    const selfClose = m[3] === '/';
    const inSkip = Object.values(skipDepth).some((v) => v > 0);

    if (tag in skipDepth) {
      if (!selfClose) skipDepth[tag] += closing ? -1 : 1;
      if (skipDepth[tag] < 0) skipDepth[tag] = 0;
      continue;
    }
    if (inSkip) continue;

    if (tag === 'g' || tag === 'a' || tag === 'svg') {
      if (closing) {
        for (let i = stack.length - 1; i >= 0; i--) {
          if (stack[i].tag === tag) { stack.splice(i, 1); break; }
        }
      } else if (!selfClose) {
        const parentM = stack.length ? stack[stack.length - 1].m : IDENTITY;
        const { m: localM, warnings: tw } = parseTransform(parseAttrs(attrStr).transform);
        for (const w of tw) warnings.push(w);
        stack.push({ tag, m: mul(parentM, localM) });
      }
      continue;
    }
    if (tag !== 'text' || closing) continue;

    const attrs = parseAttrs(attrStr);
    let inner = '';
    let endIdx = tagRe.lastIndex;
    if (!selfClose) {
      const close = editableSvg.indexOf('</text>', tagRe.lastIndex);
      if (close < 0) continue;
      inner = editableSvg.slice(tagRe.lastIndex, close);
      endIdx = close + '</text>'.length;
      tagRe.lastIndex = endIdx;
    }
    const fontSize = numOr(attrs['font-size'], 14);
    const tf = attrs.fill && !/^(none|transparent|url\()/i.test(attrs.fill) ? attrs.fill : '#333333';
    const ls = numOr(attrs['letter-spacing'], 0) || 0;
    const anchorRaw = (attrs['text-anchor'] || 'start').toLowerCase();
    const anchor = anchorRaw === 'middle' ? 'center' : anchorRaw === 'end' ? 'right' : 'left';
    const fw = String(attrs['font-weight'] || '').toLowerCase();
    const bold = fw === 'bold' || fw === 'bolder' || (Number(fw) >= 600);
    const italic = /italic|oblique/i.test(attrs['font-style'] || '');
    const db = String(attrs['dominant-baseline'] || attrs['alignment-baseline'] || '').toLowerCase();

    const x0 = numOr(attrs.x, 0);
    const y0 = numOr(attrs.y, 0);
    if (!Number.isFinite(x0) || !Number.isFinite(y0)) {
      warnings.push('跳过坐标含 NaN 的 <text>');
      continue;
    }

    // 行：<tspan> 多行（foToText 折行产物）或单行
    const rawLines = [];
    if (/<tspan\b/.test(inner)) {
      for (const tm of inner.matchAll(/<tspan\b([^>]*)>([\s\S]*?)<\/tspan>/g)) {
        const ta = parseAttrs(tm[1]);
        rawLines.push({
          text: cleanText(tm[2]).trim(),
          x: numOr(ta.x, x0),
          y: ta.y !== undefined ? numOr(ta.y, NaN) : null,
          dy: numOr(ta.dy, 0) || 0,
        });
      }
    } else {
      rawLines.push({ text: cleanText(inner).trim(), x: x0, y: y0, dy: 0 });
    }
    const lines = rawLines.filter((l) => l.text);
    if (!lines.length) continue;

    // 基线：逐行累计 dy（或 tspan 自带绝对 y）
    let cy = y0;
    for (let i = 0; i < rawLines.length; i++) {
      const l = rawLines[i];
      if (i === 0 && l.y !== null) cy = l.y;
      else if (l.y !== null) cy = l.y;
      else cy = cy + (i === 0 ? l.dy || 0 : l.dy || 0);
      l.baseline = cy;
    }
    let baseline = lines[0].baseline;
    if (/central|middle/.test(db)) baseline += 0.35 * fontSize;
    else if (/hanging|text-before-edge/.test(db)) baseline += 0.86 * fontSize;

    const lineHeight = lines.length > 1 ? Math.max(1, lines[1].baseline - lines[0].baseline) : 1.2 * fontSize;
    const boxW = numOr(attrs.width, NaN);
    const boxH = numOr(attrs.height, NaN);

    // 祖先矩阵 × 自身 transform → 绝对坐标（scale 时字号等比放大）
    const parentM = stack.length ? stack[stack.length - 1].m : IDENTITY;
    const selfTf = parseTransform(attrs.transform);
    for (const w of selfTf.warnings) warnings.push(w);
    const totalM = mul(parentM, selfTf.m);
    const scale = Math.hypot(totalM[0], totalM[1]) || 1;
    const abs = apply(totalM, lines[0].x, baseline);
    if (!Number.isFinite(abs.x) || !Number.isFinite(abs.y)) {
      warnings.push('跳过经过非法 transform 的 <text>');
      continue;
    }

    out.push({
      text: lines.map((l) => l.text).join('\n'),
      lines: lines.map((l) => l.text),
      x: abs.x,
      y: abs.y,
      baseline,
      lineHeight: lineHeight * scale,
      fontSize: fontSize * scale,
      anchor,
      bold,
      italic,
      letterSpacing: ls * scale,
      color: tf,
      boxW: Number.isFinite(boxW) ? boxW * scale : null,
      boxH: Number.isFinite(boxH) ? boxH * scale : null,
      centered: /central|middle/.test(db),
    });
  }
  return { items: out, warnings };
}

/** 颜色 → PPTX 的 6 位 HEX（不带 #） */
export function pptxColor(c, fallback = '333333') {
  const s = String(c || '').trim();
  if (/^#[0-9a-f]{3}$/i.test(s)) return (s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
  if (/^#[0-9a-f]{6,8}$/i.test(s)) return s.slice(1, 7).toUpperCase();
  const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) return [1, 2, 3].map((i) => Math.round(Number(m[i])).toString(16).padStart(2, '0')).join('').toUpperCase();
  return fallback;
}

/* ------------------------------- 版面计算 ------------------------------- */

/**
 * 选幻灯片尺寸与安全版心（英寸）：
 *  - layout='auto'（默认）：页面按图宽高比自适应，横图宽 13.333in，竖图高 7.5in，图铺满整页
 *  - layout='16:9'：锁定标准 16:9（13.333 × 7.5in），按安全区居中缩放放入，方便直接粘贴进公司 PPT 母版
 */
export const DEFAULT_SAFE_AREA_16_9 = { top: 1.1, right: 0.6, bottom: 0.4, left: 0.6 };

export function slideSizeFor(viewBox, { layout = 'auto', safeArea = null } = {}) {
  const { w, h } = parseViewBox(viewBox);
  const ratio = w / h;
  if (layout === '16:9') {
    const slideW = 13.333;
    const slideH = 7.5;
    const pad = { ...DEFAULT_SAFE_AREA_16_9, ...(safeArea || {}) };
    const availW = Math.max(1, slideW - pad.left - pad.right);
    const availH = Math.max(1, slideH - pad.top - pad.bottom);
    const scale = Math.min(availW / w, availH / h);
    const boxW = w * scale;
    const boxH = h * scale;
    const boxX = pad.left + (availW - boxW) / 2;
    const boxY = pad.top + (availH - boxH) / 2;
    return {
      width: slideW,
      height: slideH,
      ratio: slideW / slideH,
      layout: '16:9',
      safeArea: pad,
      contentBox: { x: boxX, y: boxY, w: boxW, h: boxH },
    };
  }
  let slideW;
  let slideH;
  if (ratio >= 1) {
    slideW = 13.333;
    slideH = slideW / ratio;
    if (slideH > 7.5) { slideH = 7.5; slideW = slideH * ratio; }
  } else {
    slideH = 7.5;
    slideW = slideH * ratio;
    if (slideW > 13.333) { slideW = 13.333; slideH = slideW / ratio; }
  }
  return {
    width: slideW,
    height: slideH,
    ratio,
    layout: 'auto',
    contentBox: { x: 0, y: 0, w: slideW, h: slideH },
  };
}

/** 把 collectSvgTexts 的条目换算成 PPTX 文本框几何（英寸 + 磅）；支持 16:9 安全版心偏移 */
export function layoutTextBoxes(items, viewBox, slide, fontFace) {
  const { minx, miny, w, h } = parseViewBox(viewBox);
  const box = slide.contentBox || { x: 0, y: 0, w: slide.width, h: slide.height };
  const s = box.w / w; // 英寸 / SVG 单位
  return items.map((it, idx) => {
    const F = it.fontSize;
    const px = it.x - minx;
    const py = it.y - miny;
    let left;
    let top;
    let boxW;
    let boxH;
    let valign = 'top';
    if (it.boxW !== null && it.centered && it.boxH !== null) {
      // 带 width/height 的居中文字（如 compare-cn 的双方名称胶囊）
      boxW = it.boxW;
      boxH = it.boxH;
      left = px - (it.anchor === 'center' ? boxW / 2 : it.anchor === 'right' ? boxW : 0);
      top = py - 0.35 * F - boxH / 2;
      valign = 'middle';
    } else if (it.boxW !== null) {
      const maxLineW = Math.max(...it.lines.map((l) => measurePx(l, F, it.letterSpacing)));
      boxW = Math.max(it.boxW, maxLineW * 1.16 + Math.max(F * 0.6, 4));
      left = px - (it.anchor === 'center' ? boxW / 2 : it.anchor === 'right' ? boxW : 0);
      top = py - 0.8 * it.lineHeight;
      boxH = Math.max(it.boxH ?? 0, it.lineHeight * it.lines.length + 0.25 * F);
    } else {
      const maxLineW = Math.max(...it.lines.map((l) => measurePx(l, F, it.letterSpacing)));
      boxW = maxLineW * 1.16 + Math.max(F * 0.8, 6);
      left = px - (it.anchor === 'center' ? boxW / 2 : it.anchor === 'right' ? boxW : 0);
      top = py - 0.8 * it.lineHeight;
      boxH = it.lineHeight * it.lines.length + 0.25 * F;
    }
    const toIn = (v) => v * s;
    const ptFont = F * s * 72;
    const ptLine = it.lineHeight * s * 72;
    return {
      idx,
      text: it.lines,
      x: box.x + toIn(left),
      y: box.y + toIn(top),
      w: toIn(boxW),
      h: toIn(boxH),
      fontSize: Math.max(1, Math.round(ptFont * 10) / 10),
      lineSpacing: Math.max(1, Math.round(ptLine * 10) / 10),
      charSpacing: it.letterSpacing ? Math.round(it.letterSpacing * s * 72 * 10) / 10 : 0,
      color: pptxColor(it.color),
      bold: it.bold,
      italic: it.italic,
      align: it.anchor,
      valign,
      fontFace,
    };
  });
}

/* ------------------------------- 主流程 ------------------------------- */

let tmpSeq = 0;

/**
 * 把一张图的 SVG 导出为 .pptx（同步版 SVG→文本解析 + Chrome 渲染底图 + pptxgenjs 写文件）。
 * @param {object} p
 * @param {string} p.svg            makeCase / renderToString 输出的原始 SVG（含 foreignObject 或已是真 text 均可）
 * @param {string} p.viewBox
 * @param {string} p.outFile        .pptx 输出路径
 * @param {string} [p.bg]           画布底色（#RRGGBB），默认 #FFFFFF
 * @param {string} [p.fontFace]     自定义字体 @font-face CSS（底图不含文字，可留空）
 * @param {string} [p.fontFamily]   PPTX 文本框字体名（用文档字体；留空 → Microsoft YaHei）
 * @param {number} [p.scale]        底图倍率（默认 3 → 3x 清晰度）
 * @param {string} [p.title]        文档标题（属性）
 * @param {string} [p.notes]        讲稿备注（可选，写进幻灯片备注页）
 * @param {string} [p.author]
 */
export async function exportPptx({
  svg,
  viewBox,
  outFile,
  bg = '#FFFFFF',
  fontFace = '',
  fontFamily = '',
  scale = 3,
  title = '',
  notes = '',
  author = 'infographic-library',
  layout = 'auto',
  safeArea = null,
}) {
  if (!svg || !/<svg[\s>]/.test(svg)) throw new Error('exportPptx：输入不是 SVG');
  const vb = parseViewBox(viewBox || (svg.match(/viewBox="([^"]+)"/) || [])[1]);
  const vbStr = `${vb.minx} ${vb.miny} ${vb.w} ${vb.h}`;
  const { svg: editable, stats: convStats } = foToText(svg);
  const { items, warnings } = collectSvgTexts(editable);
  const slide = slideSizeFor(vbStr, { layout, safeArea });
  const cbox = slide.contentBox;
  const face = fontFamily || 'Microsoft YaHei';
  const boxes = layoutTextBoxes(items, vbStr, slide, face);

  // 1) 去文字底图（保持其余一切不变）→ Chrome 渲成高倍 PNG
  const bgSvg = editable.replace(/<text\b[^>]*\/>|<text\b[^>]*>[\s\S]*?<\/text>/g, '');
  const tmpBase = join(tmpdir(), `wb-ig-pptxbg-${process.pid}-${++tmpSeq}`);
  let imageData;
  let imagePx;
  try {
    const r = exportFiles({ svg: bgSvg, viewBox: vbStr, outBase: tmpBase, bg, formats: ['png'], convert: false, scale, fontFace });
    const pngBuf = readFileSync(r.files.png);
    // 实际像素以 PNG 头为准（Chrome 截图会因窗口取整多出 1~2px）
    imagePx = { w: pngBuf.readUInt32BE(16), h: pngBuf.readUInt32BE(20) };
    imageData = 'image/png;base64,' + pngBuf.toString('base64');
  } finally {
    for (const f of [`${tmpBase}.png`, `${tmpBase}.text.svg`]) {
      try { if (existsSync(f)) rmSync(f, { force: true }); } catch { /* ignore */ }
    }
  }

  // 2) 写 PPTX：一页 = 一张图；底图铺满 + 原生文本框叠上去
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'INFOG', width: slide.width, height: slide.height });
  pptx.layout = 'INFOG';
  pptx.title = title || '';
  pptx.author = author;
  pptx.company = 'infographic-library';
  if (typeof pptx.theme === 'object') {
    pptx.theme = { ...(pptx.theme || {}), headFontFace: face, bodyFontFace: face, lang: 'zh-CN' };
  }

  const s = pptx.addSlide();
  s.background = { color: pptxColor(bg, 'FFFFFF') };
  s.addImage({ data: imageData, x: cbox.x, y: cbox.y, w: cbox.w, h: cbox.h, altText: title || 'infographic' });

  for (const b of boxes) {
    const content =
      b.text.length === 1
        ? b.text[0]
        : b.text.map((t, i) => ({ text: t, options: { breakLine: i < b.text.length - 1 } }));
    const opts = {
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      margin: 0,
      fontFace: b.fontFace,
      fontSize: b.fontSize,
      color: b.color,
      bold: b.bold,
      italic: b.italic,
      align: b.align,
      valign: b.valign,
      lineSpacing: b.lineSpacing,
      wrap: true,
      fit: 'none',
      isTextBox: true,
      lang: 'zh-CN',
    };
    if (b.charSpacing) opts.charSpacing = b.charSpacing;
    s.addText(content, opts);
  }
  if (notes) s.addNotes(notes);

  const dir = dirname(outFile);
  if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  await pptx.writeFile({ fileName: outFile });

  return {
    file: outFile,
    slide: {
      width: Math.round(slide.width * 1000) / 1000,
      height: Math.round(slide.height * 1000) / 1000,
      unit: 'in',
      layout: slide.layout,
      contentBox: {
        x: Math.round(cbox.x * 1000) / 1000,
        y: Math.round(cbox.y * 1000) / 1000,
        w: Math.round(cbox.w * 1000) / 1000,
        h: Math.round(cbox.h * 1000) / 1000,
      },
    },
    image: { pxWidth: imagePx.w, pxHeight: imagePx.h, scale, base: 'image/png' },
    textCount: boxes.length,
    lines: boxes.reduce((a, b) => a + b.text.length, 0),
    boxes,
    warnings: [...new Set([...warnings, ...(convStats.warnings || [])])],
  };
}
