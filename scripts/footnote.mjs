#!/usr/bin/env node
// 口径脚注独立后处理 CLI：对已有 SVG 追加「数据来源 / 统计时间 / 指标定义 / 备注」脚注
// 用法：
//   node scripts/footnote.mjs out/case-A.svg --source "内部结算表" --period "2026Q1–Q4" --definition "基础资金不含收益" --note "口径互不可比"
//   node scripts/footnote.mjs out/case-A.svg --text "一行自由文本脚注"
//   node scripts/footnote.mjs out/case-A.svg --json footnote.json [--out out/case-A.foot.svg] [--html]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, basename, resolve } from 'node:path';
import { addFootnote } from '../lib/footnote.mjs';
import { loadStyle } from '../lib/render.mjs';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  return args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const has = (name) => args.includes(`--${name}`);
const valued = new Set(['--source', '--period', '--definition', '--note', '--text', '--json', '--out', '--bg']);
const input = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
if (!input || has('help')) {
  console.error('用法：node scripts/footnote.mjs <svg> [--source ..] [--period ..] [--definition ..] [--note ..] | --text ".." | --json file] [--out <path>] [--html]');
  process.exit(1);
}
const svgPath = resolve(input);
if (!existsSync(svgPath)) { console.error(`找不到文件：${svgPath}`); process.exit(1); }

let spec = null;
const jsonPath = flag('json', null);
if (jsonPath) spec = JSON.parse(readFileSync(resolve(jsonPath), 'utf8'));
else {
  const obj = {};
  for (const k of ['source', 'period', 'definition', 'note']) {
    const v = flag(k, null);
    if (v && v !== true) obj[k] = v;
  }
  const text = flag('text', null);
  if (text && text !== true) spec = text;
  else if (Object.keys(obj).length) spec = obj;
}
if (!spec) { console.error('没有脚注内容：给 --source/--period/--definition/--note，或 --text，或 --json'); process.exit(1); }

const style = loadStyle();
const raw = readFileSync(svgPath, 'utf8');
const out = addFootnote(raw, spec, { style: style.footnote || {}, bg: style.colorBg });
const outPath = flag('out', null);
const target = outPath && outPath !== true ? resolve(outPath) : join(dirname(svgPath), basename(svgPath).replace(/\.svg$/i, '') + '.foot.svg');
writeFileSync(target, out.svg, 'utf8');
let htmlPath = null;
if (has('html')) {
  htmlPath = target.replace(/\.svg$/i, '.html');
  const title = basename(svgPath).replace(/\.svg$/i, '');
  writeFileSync(htmlPath, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title><style>html,body{margin:0;background:${style.colorBg || '#FFFFFF'}}#wrap{max-width:1400px;margin:0 auto;padding:32px 40px;box-sizing:border-box}#wrap>svg{width:100%;height:auto;display:block;max-height:92vh}</style></head><body><div id="wrap">${out.svg}</div></body></html>`, 'utf8');
}
console.log(JSON.stringify({ input: svgPath, output: target, html: htmlPath, viewBox: out.viewBox, stats: out.stats }, null, 2));
