// 口径脚注标准后处理：读 viewBox → 加高画布 → 底部追加「分隔线 + 真 <text> 脚注」（自动折行）
// 「口径脚注」不是配图说明，而是让图上的数可被追问的一组元信息：数据来源 / 统计时间 / 指标定义 / 备注
// 输出的是真 <text>（不是 foreignObject），导出层 foToText 不会碰它，PDF/PNG/可编辑 SVG 三份都带。
import { charWidth, tokenize } from './export.mjs';
import { FOOTNOTE_COLORS, isDarkBg, footnoteColorFor } from './palettes.mjs';

/**
 * 脚注专用折行：字段之间用「 ｜ 」分隔、字段标签（如「指标定义：」）整体不拆、分隔符不落在行首
 * 比通用 wrapText 更稳：不会出现「指标定 / 义：」这种把标签拆开的断行。
 */
export function wrapFootnote(paras, maxEm, sep = ' ｜ ') {
  const sepW = [...sep].reduce((a, c) => a + charWidth(c), 0);
  const out = [];
  for (const para of paras) {
    const segs = sep ? para.split(sep) : [para];
    const segTokenLists = segs.map((seg) => {
      const m = seg.match(/^([^：:]{1,10}[：:])([\s\S]*)$/);
      const sub = m ? tokenize(m[2]) : tokenize(seg);
      if (m) {
        const lw = [...m[1]].reduce((a, c) => a + charWidth(c), 0);
        if (sub.length && sub[0].s !== ' ') sub[0] = { s: m[1] + sub[0].s, w: lw + sub[0].w };
        else sub.unshift({ s: m[1], w: lw });
      }
      return sub;
    });
    let cur = '';
    let curW = 0;
    const flush = () => {
      out.push(cur.replace(/\s+$/, ''));
      cur = '';
      curW = 0;
    };
    segTokenLists.forEach((tokens, si) => {
      const firstNonSpace = tokens.findIndex((t) => t.s !== ' ');
      tokens.forEach((tk, ti) => {
        if (tk.s === ' ') {
          if (cur && curW + tk.w <= maxEm) {
            cur += ' ';
            curW += tk.w;
          }
          return;
        }
        const isSegStart = ti === firstNonSpace;
        const extra = si > 0 && isSegStart && cur ? sepW : 0;
        if (cur && curW + extra + tk.w > maxEm) flush();
        if (si > 0 && isSegStart && cur) {
          cur += sep;
          curW += sepW;
        }
        if (tk.w > maxEm) {
          for (const ch of tk.s) {
            const cw = charWidth(ch);
            if (cur && curW + cw > maxEm) flush();
            cur += ch;
            curW += cw;
          }
        } else {
          cur += tk.s;
          curW += tk.w;
        }
      });
    });
    if (cur) flush();
  }
  return out.filter((l) => l.trim());
}

export const FOOTNOTE_DEFAULTS = {
  fontSize: 11.5,
  lineHeight: 1.45,
  color: FOOTNOTE_COLORS.light,
  rule: '#D9DEE4',
  darkColor: FOOTNOTE_COLORS.dark,
  darkRule: '#5A6672',
  gap: 14,        // 正文底部 → 分隔线的留白
  padTop: 16,     // 分隔线 → 第一行文字
  padBottom: 12,  // 最后一行 → 画布底
  sidePad: 20,    // 左右与引擎画布内边距对齐
  divider: true,
  separator: ' ｜ ',
  labels: { source: '数据来源', period: '统计时间', definition: '指标定义', note: '备注' },
};

const fmt = (n) => (Math.round(n * 100) / 100).toString();
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function pick(obj, keys) {
  for (const k of keys) {
    const v = obj[k];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

/**
 * 把各种输入归一成「段落数组」：
 *  - string            → 按换行切成段落
 *  - string[]          → 每项一段
 *  - { source, period, definition, note, lines } → 前四项按「标签：值」用分隔符串成一段（也接受中文键：来源/时间/定义/备注/说明）
 */
export function normalizeFootnote(input, cfg = FOOTNOTE_DEFAULTS) {
  if (input == null) return [];
  if (typeof input === 'string') return input.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (Array.isArray(input)) return input.flatMap((x) => normalizeFootnote(x, cfg));
  if (typeof input !== 'object') return [];

  const labels = { ...FOOTNOTE_DEFAULTS.labels, ...(cfg.labels || {}) };
  const sep = cfg.separator ?? FOOTNOTE_DEFAULTS.separator;
  const segs = [];
  const pairs = [
    ['source', ['source', '来源', '数据来源']],
    ['period', ['period', '时间', '统计时间', '区间']],
    ['definition', ['definition', 'def', '定义', '口径', '指标定义']],
    ['note', ['note', '备注', '说明']],
  ];
  for (const [key, aliases] of pairs) {
    const v = pick(input, aliases);
    if (v) segs.push(`${labels[key]}：${v}`);
  }
  const paras = [];
  if (segs.length) paras.push(segs.join(sep));
  const extra = input.lines ?? input.text;
  if (extra) paras.push(...normalizeFootnote(extra, cfg));
  return paras;
}

/** 脚注字段别名（与 normalizeFootnote 保持一致） */
export const FOOTNOTE_FIELD_ALIASES = {
  source: ['source', '来源', '数据来源'],
  period: ['period', '时间', '统计时间', '区间'],
  definition: ['definition', 'def', '定义', '口径', '指标定义'],
  note: ['note', '备注', '说明'],
};
/** 对外交付的最低要求：数据来源 + 统计时间 */
export const FOOTNOTE_REQUIRED = ['source', 'period'];

const STRICT_SOURCE_RE = /(?:数据来源|来源|source)/i;
const STRICT_PERIOD_RE = /(?:统计时间|时间|区间|period|\b20\d{2}\b)/i;

function auditPlainTextStrict(paras) {
  const joined = paras.join('\n');
  const missing = [];
  if (!STRICT_SOURCE_RE.test(joined)) missing.push('source');
  if (!STRICT_PERIOD_RE.test(joined)) missing.push('period');
  return missing;
}

/**
 * 口径脚注体检（不渲染）：有没有脚注？对外交付必备的 source / period 是否齐？
 * @param {string|string[]|object|null} input
 * @param {object} [cfg]
 * @param {{strict?:boolean}} [opts] strict=true（--require-footnote 等门禁）时纯文本也必须同时含来源与时间标识
 * @returns {{hasFootnote:boolean, fields:string[], missing:string[], okForDelivery:boolean}}
 */
export function footnoteAudit(input, cfg = FOOTNOTE_DEFAULTS, { strict = false } = {}) {
  const empty = { hasFootnote: false, fields: [], missing: FOOTNOTE_REQUIRED.slice(), okForDelivery: false };
  if (input == null) return empty;
  if (typeof input === 'string' || Array.isArray(input)) {
    const paras = normalizeFootnote(input, cfg);
    const has = paras.length > 0;
    if (!has) return empty;
    if (strict) {
      const missing = auditPlainTextStrict(paras);
      return { hasFootnote: true, fields: ['text'], missing, okForDelivery: missing.length === 0 };
    }
    return { hasFootnote: true, fields: ['text'], missing: [], okForDelivery: true };
  }
  if (typeof input !== 'object') return empty;
  const fields = [];
  for (const [key, aliases] of Object.entries(FOOTNOTE_FIELD_ALIASES)) {
    if (pick(input, aliases)) fields.push(key);
  }
  const extra = input.lines ?? input.text;
  const extraParas = extra ? normalizeFootnote(extra, cfg) : [];
  if (extraParas.length) fields.push('text');
  const missing = FOOTNOTE_REQUIRED.filter((k) => !fields.includes(k));
  if (fields.includes('text')) {
    if (strict) {
      const textMissing = auditPlainTextStrict(extraParas);
      const stillMissing = missing.filter((k) => textMissing.includes(k));
      return { hasFootnote: true, fields, missing: stillMissing, okForDelivery: stillMissing.length === 0 };
    }
    // 非严格模式：纯文本脚注（lines/text）视作已填，向后兼容
    return { hasFootnote: true, fields, missing: [], okForDelivery: true };
  }
  return { hasFootnote: fields.length > 0, fields, missing, okForDelivery: fields.length > 0 && missing.length === 0 };
}

function cssColorToHex(raw) {
  const s = String(raw || '').trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s)) return s;
  const m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/i);
  if (m) {
    if (m[4] !== undefined && Number(m[4]) <= 0.01) return '';
    return '#' + [1, 2, 3].map((i) => Math.max(0, Math.min(255, Math.round(Number(m[i])))).toString(16).padStart(2, '0')).join('');
  }
  return '';
}

/**
 * 探测 SVG 实际可见底色，按视觉覆盖顺序：
 *   全画布背景 <rect> > <svg> style/attr background(-color) > opts.bg > #FFFFFF
 */
export function detectSvgBg(svg, vb, fallbackBg = '') {
  const [vbX, vbY, vbW, vbH] = vb;
  let rectBg = '';
  for (const rm of svg.matchAll(/<rect\b([^>]*)\/?>/gi)) {
    const attrs = rm[1];
    const getA = (k) => (attrs.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`, 'i')) || [])[1] || '';
    const fill = cssColorToHex(getA('fill'));
    if (!fill) continue;
    const rw = getA('width');
    const rh = getA('height');
    const rx = parseFloat(getA('x')) || 0;
    const ry = parseFloat(getA('y')) || 0;
    const fullPct = rw === '100%' && rh === '100%';
    const fullVb = Number(rw) >= vbW - 1 && Number(rh) >= vbH - 1 && rx <= vbX + 1 && ry <= vbY + 1;
    if (fullPct || fullVb) {
      rectBg = fill;
      break;
    }
  }
  if (rectBg) return rectBg;

  const svgTag = (svg.match(/<svg\b[^>]*>/i) || [])[0] || '';
  const styleBg = (svgTag.match(/background(?:-color)?:\s*(#[0-9a-fA-F]{3,6}|rgba?\([^)]+\))/i) || [])[1];
  const parsedSvgBg = cssColorToHex(styleBg);
  if (parsedSvgBg) return parsedSvgBg;

  return cssColorToHex(fallbackBg) || '#FFFFFF';
}

/**
 * 给已有 SVG 追加口径脚注。
 * @param {string} svg 引擎渲染出的 SVG（含 viewBox）
 * @param {string|string[]|object} input 见 normalizeFootnote
 * @param {object} [opts]
 * @param {object} [opts.style] style.json 的 footnote 配置（覆盖 DEFAULTS）
 * @param {string} [opts.bg]   画布底色，用于判断深浅（缺省读 SVG 上的 background-color）
 * @returns {{svg:string, viewBox:string, stats:{lines:number, added:number, height:number, text:string}}}
 */
export function addFootnote(svg, input, { style = {}, bg = '', fontFamily = '', replace = false } = {}) {
  let baseSvg = svg;
  if (/<g\b[^>]*\bid="ig-footnote"/.test(baseSvg)) {
    if (!replace) throw new Error('SVG 已包含口径脚注（id="ig-footnote"）；如需覆盖请传 replace: true');
    const oldVb = (baseSvg.match(/data-ig-orig-vb="([^"]+)"/) || [])[1];
    baseSvg = baseSvg.replace(/<g\b[^>]*\bid="ig-footnote"[^>]*>[\s\S]*?<\/g>/g, '');
    if (oldVb) {
      const [, , , origH] = oldVb.trim().split(/[\s,]+/).map(Number);
      baseSvg = baseSvg.replace(/viewBox="[^"]+"/, `viewBox="${oldVb}"`);
      if (Number.isFinite(origH)) baseSvg = baseSvg.replace(/(<svg\b[^>]*?)\sheight="[^"]*"/, `$1 height="${fmt(origH)}"`);
    }
  }
  const cfg = {
    ...FOOTNOTE_DEFAULTS,
    ...style,
    labels: { ...FOOTNOTE_DEFAULTS.labels, ...(style.labels || {}) },
  };
  const paras = normalizeFootnote(input, cfg);
  if (!paras.length) throw new Error('脚注内容为空：至少给 source / period / definition / note 之一，或一段文字');

  const vbStr = (baseSvg.match(/viewBox="([^"]+)"/) || [])[1];
  if (!vbStr) throw new Error('SVG 缺 viewBox，无法追加脚注');
  const [vbX, vbY, vbW, vbH] = vbStr.trim().split(/[\s,]+/).map(Number);
  if (![vbX, vbY, vbW, vbH].every(Number.isFinite)) throw new Error(`viewBox 解析失败：${vbStr}`);

  const bottom = vbY + vbH;
  const x0 = vbX + cfg.sidePad;
  const availW = Math.max(120, vbW - cfg.sidePad * 2);
  const maxEm = (availW / cfg.fontSize) * 0.99;

  const lines = wrapFootnote(paras, maxEm, cfg.separator);
  if (!lines.length) throw new Error('脚注内容为空（折行后无有效行）');

  const lh = cfg.fontSize * cfg.lineHeight;
  const added = cfg.gap + cfg.padTop + lines.length * lh + cfg.padBottom;
  const newH = vbH + added;
  const newVb = `${fmt(vbX)} ${fmt(vbY)} ${fmt(vbW)} ${fmt(newH)}`;

  const detectedBg = detectSvgBg(baseSvg, [vbX, vbY, vbW, vbH], bg);
  const color = footnoteColorFor(detectedBg, { light: cfg.color, dark: cfg.darkColor });
  const ruleColor = isDarkBg(detectedBg) ? cfg.darkRule : cfg.rule;

  const ruleY = bottom + cfg.gap;
  const ffAttr = fontFamily ? ` font-family="${esc(fontFamily)}"` : '';
  const g = [`<g id="ig-footnote" data-ig-orig-vb="${vbStr}"${ffAttr}>`];
  if (cfg.divider) {
    g.push(`<rect x="${fmt(x0)}" y="${fmt(ruleY)}" width="${fmt(availW)}" height="1" fill="${ruleColor}"/>`);
  }
  lines.forEach((t, i) => {
    const baseline = ruleY + cfg.padTop + i * lh + lh / 2 + cfg.fontSize * 0.36;
    g.push(`<text x="${fmt(x0)}" y="${fmt(baseline)}" font-size="${cfg.fontSize}" font-weight="400" fill="${color}">${esc(t)}</text>`);
  });
  g.push('</g>');

  let out = baseSvg.replace(/viewBox="[^"]+"/, `viewBox="${newVb}"`);
  out = out.replace(/(<svg\b[^>]*?)\sheight="[^"]*"/, `$1 height="${fmt(newH)}"`);
  const idx = out.lastIndexOf('</svg>');
  if (idx < 0) throw new Error('SVG 缺少 </svg> 结束标签');
  out = out.slice(0, idx) + g.join('') + out.slice(idx);

  return {
    svg: out,
    viewBox: newVb,
    stats: { lines: lines.length, added: Math.round(added * 100) / 100, height: Math.round(newH * 100) / 100, text: paras.join('\n') },
  };
}
