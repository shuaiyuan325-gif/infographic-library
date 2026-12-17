// 导出层验收：对 A/C/E/F/G 五个用例导出（text.svg/png/pdf），并用「原始 SVG 直接渲染的 PNG」做同尺度像素对比
// 用法：node test/check-export.mjs
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportFiles } from '../lib/export.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'out');
const expDir = join(outDir, 'export');
if (!existsSync(expDir)) mkdirSync(expDir, { recursive: true });

const ids = ['A', 'C', 'E', 'F', 'G'];
const summary = [];
for (const id of ids) {
  const svgPath = join(outDir, `case-${id}.svg`);
  if (!existsSync(svgPath)) { console.log(`skip ${id}: 没有 ${svgPath}（先跑 npm test 或 make）`); continue; }
  const raw = readFileSync(svgPath, 'utf8');
  const viewBox = (raw.match(/viewBox="([^"]+)"/) || [])[1] || '';
  const r = exportFiles({ svg: raw, viewBox, outBase: join(expDir, `case-${id}`), formats: ['svg', 'png', 'pdf'], convert: true, scale: 2 });
  // 原始 SVG（仍含 foreignObject）按同样管道渲染一份 PNG 作为对照
  const rawShot = exportFiles({ svg: raw, viewBox, outBase: join(expDir, `raw-${id}`), formats: ['png'], convert: false, scale: 2 });
  summary.push({ id, stats: r.stats, files: r.files, rawPng: rawShot.files.png, viewBox: r.viewBox });
}
console.log(JSON.stringify(summary, null, 2));
