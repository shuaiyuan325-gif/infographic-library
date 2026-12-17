// 渲染层：把 (模板, 数据块, 风格) 拼成 DSL 并渲染成 SVG / 自包含 HTML
import { renderToString } from '@antv/infographic/ssr';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resolveStyle } from './palettes.mjs';
import { installIconLoader, resetIconReport, getIconReport } from './icons.mjs';
import { installCompareCn } from './compare-cn.mjs';

export const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** 解析后的风格：{source, paletteId, palette, colorPrimary, colorBg, fontFamily} */
export function loadStyle({ stylePath, paletteId } = {}) {
  return resolveStyle({ stylePath, paletteId });
}

export function themeBlock(style) {
  const lines = ['theme'];
  if (style.colorPrimary) lines.push(`  colorPrimary ${style.colorPrimary}`);
  if (style.colorBg) lines.push(`  colorBg ${style.colorBg}`);
  if (Array.isArray(style.palette) && style.palette.length) lines.push(`  palette ${style.palette.join(' ')}`);
  // 自定义字体：必须已通过 measury 注册过度量，否则会截断标题。空 = 用内置字体。
  if (style.fontFamily) {
    lines.push('  base', '    text', `      font-family ${style.fontFamily}`);
  }
  return lines.join('\n');
}

/** data 块：以 "data" 开头的缩进文本 */
export function buildDsl(template, dataBlock, style) {
  return `infographic ${template}\n${themeBlock(style)}\n${dataBlock.trim()}\n`;
}

export async function renderDsl(dsl, opts = {}) {
  installIconLoader();
  await installCompareCn();
  resetIconReport();
  const raw = await renderToString(dsl, { width: opts.width ?? 1400, height: opts.height ?? 900 });
  const svg = raw.replace(/<\?xml[^>]*\?>\s*/g, '');
  const viewBox = (svg.match(/viewBox="([^"]+)"/) || [])[1] || '';
  return { svg, viewBox, icons: getIconReport() };
}

/** 自包含 HTML（预览用；SVG 内联，无外部依赖；自定义字体可经 fontFace 注入 @font-face） */
export function toHtml(svg, { title = 'infographic', bg = '#FFFFFF', fontFace = '' } = {}) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>
${fontFace ? `<style id="ig-fontface">${fontFace}</style>` : ''}<style>html,body{margin:0;background:${bg}}#wrap{max-width:1400px;margin:0 auto;padding:32px 40px;box-sizing:border-box}#wrap>svg{width:100%;height:auto;display:block;max-height:86vh}</style>
</head><body><div id="wrap">${svg}</div></body></html>`;
}

export function writeOutputs(outDir, name, svg, meta = {}) {
  writeFileSync(join(outDir, `${name}.svg`), svg);
  writeFileSync(join(outDir, `${name}.html`), toHtml(svg, meta));
  return { svg: join(outDir, `${name}.svg`), html: join(outDir, `${name}.html`) };
}
