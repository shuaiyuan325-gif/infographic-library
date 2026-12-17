// 从「用户提供的模板文件」里提取配色 → 生成自定义色板（style.json custom 模式）
// 支持：.pptx / .docx / .xlsx（读主题 theme1.xml）、.html / .htm / .css / .svg（按出现频次）
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';

const ZIP_THEME_PATH = {
  '.pptx': 'ppt/theme/theme1.xml',
  '.docx': 'word/theme/theme1.xml',
  '.xlsx': 'xl/theme/theme1.xml',
};

// Office 主题色槽位 → 语义：lt1=背景, dk1=正文, dk2=标题/主色, accent1..6=强调色
const SLOT_ROLE = { lt1: 'bg', dk1: 'text', dk2: 'primary', accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6' };

export function extractFromOffice(filePath) {
  const ext = extname(filePath).toLowerCase();
  const themePath = ZIP_THEME_PATH[ext];
  const buf = readFileSync(filePath);
  const zip = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === themePath });
  const raw = zip[themePath];
  if (!raw) throw new Error(`没在 ${filePath} 里找到 ${themePath}（可能是旧版格式或损坏）`);
  const xml = strFromU8(raw);
  const scheme = (xml.match(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/) || [])[0];
  if (!scheme) throw new Error('theme1.xml 里没有 <a:clrScheme>');
  const slots = {};
  for (const m of scheme.matchAll(/<a:(dk1|lt1|dk2|lt2|accent[1-6]|hlink|folHlink)>([\s\S]*?)<\/a:\1>/g)) {
    const inner = m[2];
    const srgb = (inner.match(/<a:srgbClr[^>]*val="([0-9A-Fa-f]{6})"/) || [])[1];
    const sys = (inner.match(/<a:sysClr[^>]*lastClr="([0-9A-Fa-f]{6})"/) || [])[1];
    const hex = srgb || sys;
    if (hex) slots[m[1]] = '#' + hex.toUpperCase();
  }
  const pick = (k) => slots[k];
  const bg = pick('lt1') || '#FFFFFF';
  const primary = pick('dk2') || pick('accent1') || pick('dk1') || '#1F3A5F';
  const palette = [];
  for (const k of ['primary', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6']) {
    const c = k === 'primary' ? primary : slots[k];
    if (c && !palette.includes(c) && c.toUpperCase() !== bg.toUpperCase()) palette.push(c);
  }
  return {
    kind: 'office-theme',
    tool: `${ext.slice(1)} / theme1.xml`,
    bg,
    primary,
    palette: palette.slice(0, 6),
    slots,
    source: filePath,
  };
}

/** 从 HTML / CSS / SVG 文本按频次取色（写模板时最常用） */
export function extractFromText(filePath) {
  const text = readFileSync(filePath, 'utf8');
  const counts = new Map();
  for (const m of text.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
    const hex = '#' + m[1].toUpperCase();
    counts.set(hex, (counts.get(hex) || 0) + 1);
  }
  // 也收 rgb() / rgba()
  for (const m of text.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/g)) {
    const hex = '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase();
    counts.set(hex, (counts.get(hex) || 0) + 1);
  }
  const all = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([hex, n]) => ({ hex, n }));
  if (!all.length) throw new Error(`在 ${filePath} 里没找到 #RRGGBB / rgb() 颜色`);
  const isNeutral = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return Math.max(r, g, b) - Math.min(r, g, b) <= 24;
  };
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };
  const bg = all.find((c) => lum(c.hex) > 0.92)?.hex || '#FFFFFF';
  const primary = all.find((c) => !isNeutral(c.hex) && lum(c.hex) < 0.75)?.hex || all.find((c) => lum(c.hex) < 0.5)?.hex || all[0].hex;
  const palette = all.filter((c) => c.hex !== bg && lum(c.hex) < 0.92).map((c) => c.hex).slice(0, 8);
  return { kind: 'text-colors', tool: extname(filePath).toLowerCase(), bg, primary, palette, counts: all.slice(0, 12), source: filePath };
}

export function extractPalette(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (ZIP_THEME_PATH[ext]) return extractFromOffice(filePath);
  if (['.html', '.htm', '.css', '.svg', '.txt', '.json'].includes(ext)) return extractFromText(filePath);
  throw new Error(`不支持提取该格式（${ext}）：支持 pptx/docx/xlsx/html/css/svg`);
}
