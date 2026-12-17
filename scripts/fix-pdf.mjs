#!/usr/bin/env node
// 单独修已有 PDF 的 ToUnicode 兼容字：node scripts/fix-pdf.mjs <file.pdf> [<file2.pdf> ...] [--dry-run] [--json]
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fixPdfToUnicodeFile, fixPdfToUnicodeBuffer } from '../lib/pdf-text.mjs';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const asJson = args.includes('--json');
const files = args.filter((a) => !a.startsWith('--'));
if (!files.length) {
  console.error('用法：node scripts/fix-pdf.mjs <file.pdf> [...] [--dry-run] [--json]');
  process.exit(1);
}

let bad = 0;
for (const f of files) {
  const p = resolve(f);
  if (!existsSync(p)) { console.error(`找不到文件：${f}`); bad++; continue; }
  if (dry) {
    const r = fixPdfToUnicodeBuffer(readFileSync(p));
    const out = { file: p, dryRun: true, changed: r.changed, maps: r.maps, fixes: r.fixes, skipped: r.skipped };
    console.log(asJson ? JSON.stringify(out) : `${r.changed ? '可修复' : '无需修复'}：${f}（${r.maps} 个字体 / ${r.fixes.length} 个目标）`);
    continue;
  }
  const r = fixPdfToUnicodeFile(p);
  if (asJson) console.log(JSON.stringify({ ...r, dryRun: false }));
  else console.log(`${r.changed ? '已修复' : '无需修复'}：${f}（changed=${r.changed}, maps=${r.maps}, fixes=${r.fixes.length}${r.skipped.length ? `, skipped=${r.skipped.join(',')}` : ''}）`);
}
process.exit(bad ? 1 : 0);
