// 配色库解析：style.json 只存「用哪套」，调色板内容都在 palettes.json（唯一来源）
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPalette } from './extract-palette.mjs';

export const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PALETTES_PATH = join(SKILL_ROOT, 'lib/palettes.json');
export const STYLE_PATH = join(SKILL_ROOT, 'style.json');

export const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/* ------------------------------ 对比度校验（WCAG 2.x） ------------------------------ */
// 交付底线：主色/正文文字 vs 画布底 ≥ 4.5:1（AA 正文）；11.5px 脚注灰 vs 画布底 ≥ 4.5:1（AA 正文）；
// 数据色（图形/色块）vs 画布底 ≥ 3:1 是建议值（不达标的做告警，靠标签/描边补偿）。
export const CONTRAST_THRESHOLDS = { primary: 4.5, footnote: 4.5, graphic: 3 };
// 与 footnote.mjs 的 FOOTNOTE_DEFAULTS.color / darkColor 同源（footnote.mjs 从这里引用）
// #59636E 在白底 6.11:1、云上舞白 #F0EEE9 5.27:1，12/13 套均满足 AA 4.5:1
export const FOOTNOTE_COLORS = { light: '#59636E', dark: '#C3CAD2' };
// WCAG 相对亮度中点 sqrt(1.05 * 0.05) - 0.05 ≈ 0.179
export const DARK_BG_LUMINANCE = 0.179;

function normalizeHex(hex) {
  let h = String(hex ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error(`色值不合法：${hex}（要 #RGB 或 #RRGGBB）`);
  return h.toLowerCase();
}

/** WCAG 相对亮度（0 黑 – 1 白）；非法色值直接报错 */
export function relativeLuminance(hex) {
  const h = normalizeHex(hex);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 对比度（1–21，保留 2 位）；顺序无关 */
export function contrast(hex1, hex2) {
  const a = relativeLuminance(hex1);
  const b = relativeLuminance(hex2);
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

/** 画布底是不是深色（决定脚注用浅灰还是深灰——与 footnote.mjs 判深底一致） */
export function isDarkBg(hex) {
  return relativeLuminance(hex) < DARK_BG_LUMINANCE;
}

/** 按实际对比度动态择优：先在 light/dark 两档脚注灰里选对比度高者；中灰底仍 <4.5 时回退 #1A1A1A / #FFFFFF */
export function footnoteColorFor(bg = '#FFFFFF', { light = FOOTNOTE_COLORS.light, dark = FOOTNOTE_COLORS.dark, minRatio = CONTRAST_THRESHOLDS.footnote } = {}) {
  const cLight = contrast(light, bg);
  const cDark = contrast(dark, bg);
  const best = cDark > cLight ? { color: dark, ratio: cDark } : { color: light, ratio: cLight };
  if (best.ratio >= minRatio) return best.color;
  const cInk = contrast('#1A1A1A', bg);
  const cWhite = contrast('#FFFFFF', bg);
  return cWhite > cInk ? '#FFFFFF' : '#1A1A1A';
}

/**
 * 一套配色的对比度体检：
 *  - primary：主色/正文 vs bg，必须 ≥ 4.5
 *  - footnote：脚注灰 vs bg（深底自动取浅灰），必须 ≥ 3
 *  - graphics：每个数据色 vs bg，< 3 只告警（lowGraphics / graphicWarn）
 * @returns {{bg:string,darkBg:boolean,primary:{color:string,ratio:number,required:number,pass:boolean},footnote:{...},graphics:Array<{color:string,ratio:number,required:number,pass:boolean}>,lowGraphics:string[],minGraphic:{color:string,ratio:number}|null,ok:boolean,graphicWarn:boolean,warn:boolean,failures:string[]}}
 */
export function contrastAudit({ palette = [], primary, bg = '#FFFFFF', footnoteColor } = {}) {
  const bgHex = bg || '#FFFFFF';
  const p = primary || (Array.isArray(palette) && palette[0]) || '#000000';
  const fnColor = footnoteColor || footnoteColorFor(bgHex);
  const primaryRatio = contrast(p, bgHex);
  const footnoteRatio = contrast(fnColor, bgHex);
  const graphics = (Array.isArray(palette) ? palette : []).map((c) => {
    const ratio = contrast(c, bgHex);
    return { color: c, ratio, required: CONTRAST_THRESHOLDS.graphic, pass: ratio >= CONTRAST_THRESHOLDS.graphic };
  });
  const lowGraphics = graphics.filter((g) => !g.pass).map((g) => g.color);
  const minGraphic = graphics.reduce((m, g) => (!m || g.ratio < m.ratio ? g : m), null);
  const primaryPass = primaryRatio >= CONTRAST_THRESHOLDS.primary;
  const footnotePass = footnoteRatio >= CONTRAST_THRESHOLDS.footnote;
  const failures = [];
  if (!primaryPass) failures.push('primary');
  if (!footnotePass) failures.push('footnote');
  return {
    bg: bgHex,
    darkBg: isDarkBg(bgHex),
    primary: { color: p, ratio: primaryRatio, required: CONTRAST_THRESHOLDS.primary, pass: primaryPass },
    footnote: { color: fnColor, ratio: footnoteRatio, required: CONTRAST_THRESHOLDS.footnote, pass: footnotePass },
    graphics,
    lowGraphics,
    minGraphic: minGraphic ? { color: minGraphic.color, ratio: minGraphic.ratio } : null,
    ok: primaryPass && footnotePass,
    graphicWarn: lowGraphics.length > 0,
    warn: lowGraphics.length > 0 || failures.length > 0,
    failures,
  };
}

/** 配色库单条（palettes.json 的 preset 对象）→ 对比度体检 */
export function auditPalette(p) {
  return contrastAudit({ palette: p.palette, primary: p.primary, bg: p.bg || '#FFFFFF' });
}

export function loadPalettes(p = PALETTES_PATH) {
  const raw = JSON.parse(readFileSync(p, 'utf8'));
  return {
    meta: raw._meta || {},
    list: raw.palettes,
    map: Object.fromEntries(raw.palettes.map((x) => [x.id, x])),
  };
}

export function assertColors(colors, label = 'palette') {
  if (!Array.isArray(colors) || colors.length < 2) throw new Error(`${label} 至少需要 2 个色值`);
  for (const c of colors) {
    if (!HEX_RE.test(c)) throw new Error(`${label} 里的色值不合法：${c}（要 #RRGGBB）`);
  }
}

/**
 * 解析出最终渲染用风格。优先级：显式 paletteId > style.custom（paletteMode=custom） > style.paletteId
 * 返回对象额外带 footnote（style.json 的 footnote 配置原样透传，供 lib/footnote.mjs 使用）。
 * @returns {{source:'preset'|'custom', paletteId:string|null, name:string, palette:string[], colorPrimary:string, colorBg:string, fontFamily:string, footnote:object, note?:string}}
 */
export function resolveStyle({ stylePath = STYLE_PATH, paletteId = null } = {}) {
  const style = JSON.parse(readFileSync(stylePath, 'utf8'));
  const { map, list } = loadPalettes();

  let out;
  if (paletteId) {
    const p = map[paletteId];
    if (!p) throw new Error(`未知 paletteId：${paletteId}（可用：${list.map((x) => x.id).join(', ')}）`);
    out = fromPreset(p);
  } else if (style.paletteMode === 'custom') {
    const c = style.custom || {};
    out = customStyle({
      name: c.name || '自定义配色',
      palette: c.palette,
      primary: c.primary,
      bg: c.bg,
      note: c.note || '来自 style.json 的 custom 配色',
    });
  } else {
    const id = style.paletteId || 'report-navy-brick';
    const p = map[id];
    if (!p) throw new Error(`style.json 的 paletteId 不存在：${id}（可用：${list.map((x) => x.id).join(', ')}）`);
    out = fromPreset(p);
  }
  out.fontFamily = style.fontFamily || '';
  // 自定义字体：度量文件 + 字体文件（由 scripts/register-font.mjs --write 写入；fontFamily 为空时都用内置字体）
  out.fontFile = style.fontFile || '';
  out.fontMetrics = style.fontMetrics || '';
  out.fontBoldFile = style.fontBoldFile || '';
  out.fontMetricsBold = style.fontMetricsBold || '';
  out.fontDisplayName = style.fontDisplayName || '';
  out.footnote = style.footnote || {};
  return out;
}

function fromPreset(p) {
  assertColors(p.palette, p.id);
  return {
    source: 'preset',
    paletteId: p.id,
    name: p.name,
    palette: p.palette.slice(),
    colorPrimary: p.primary,
    colorBg: p.bg || '#FFFFFF',
    fontFamily: '',
    footnote: {},
    note: p.note || '',
  };
}

/** 由一组色值直接构造「自定义风格」对象（不写盘；写盘用 scripts/palette.mjs custom） */
export function customStyle({ name = '自定义配色', palette, primary, bg = '#FFFFFF', note = '自定义配色' } = {}) {
  assertColors(palette, 'palette');
  const p = primary || palette[0];
  if (!HEX_RE.test(p)) throw new Error(`primary 不合法：${p}（要 #RRGGBB）`);
  const b = bg || '#FFFFFF';
  if (!HEX_RE.test(b)) throw new Error(`bg 不合法：${b}（要 #RRGGBB）`);
  return {
    source: 'custom',
    paletteId: null,
    name,
    palette: palette.slice(),
    colorPrimary: p,
    colorBg: b,
    fontFamily: '',
    footnote: {},
    note,
  };
}

/** 一步：从用户给的模板文件（pptx/docx/xlsx/html/css/svg）提取配色 → 当次渲染用的风格对象（不写 style.json） */
export function styleFromFile(file, { name, primary, bg, max = 6 } = {}) {
  const ex = extractPalette(file);
  const palette = (ex.palette || []).slice(0, max);
  if (palette.length < 2) throw new Error(`从 ${basename(file)} 提取到的可用色不足 2 个`);
  return customStyle({
    name: name || `来自模板：${basename(file)}`,
    palette,
    primary: primary || ex.primary,
    bg: bg || ex.bg || '#FFFFFF',
    note: `自动提取自 ${file}`,
  });
}

/** 一步：从用户给的色值（"#1F3A5F,#C8553D,..."）构造当次渲染用的风格对象（不写 style.json） */
export function styleFromColors(colors, { name = '用户色值', primary, bg = '#FFFFFF' } = {}) {
  const list = (Array.isArray(colors) ? colors : String(colors).split(',')).map((s) => s.trim()).filter(Boolean);
  if (list.length < 2) throw new Error('至少需要 2 个色值（如 "#1F3A5F,#C8553D,#E8B84B"）');
  return customStyle({ name, palette: list, primary: primary || list[0], bg, note: '用户直接提供的色值' });
}

/**
 * 创建信息图时的「配色来源」询问载荷（给 Agent 转成提问，三选一）：
 *  1) template 用户提供模板/色值 → extract / custom 读取适配
 *  2) library  从配色库挑一套 → use <id> 或当次 --palette <id>
 *  3) keep     沿用当前默认（style.json 现值）
 */
export function paletteQuestion() {
  const { list } = loadPalettes();
  const cur = resolveStyle();
  return {
    question: '这张图用哪套配色？',
    header: '配色',
    options: [
      {
        key: 'template',
        label: '我提供配色（模板文件或色值），你读取适配',
        hint: '给 PPT/Word/Excel/HTML/CSS/SVG 文件 → node scripts/palette.mjs extract <文件> --write；或给几个 #hex → custom --colors "…"；也可只在当次生效：make.mjs … --palette-from <文件> / --palette-colors "#…"',
      },
      {
        key: 'library',
        label: '从配色库挑一套',
        hint: `共 ${list.length} 套（预览 out/palettes.html）：node scripts/palette.mjs list → use <id>（写回 style.json）或 make.mjs … --palette <id>（仅当次）`,
      },
      {
        key: 'keep',
        label: `沿用当前默认（${cur.name}）`,
        hint: '无需操作，直接渲染',
      },
    ],
    current: { source: cur.source, id: cur.paletteId || 'custom', name: cur.name, primary: cur.colorPrimary, bg: cur.colorBg },
    library: list.map((p) => ({ id: p.id, name: p.name, category: p.category, primary: p.primary, bg: p.bg || '#FFFFFF', palette: p.palette })),
  };
}

/** 把自定义/预设写回 style.json（保留 fontFamily） */
export function writeStyle(styleObj, stylePath = STYLE_PATH) {
  const merged = { ...JSON.parse(readFileSync(stylePath, 'utf8')), ...styleObj };
  writeJson(stylePath, merged);
  return merged;
}

function writeJson(path, obj) {
  writeFileSync(path, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}
