#!/usr/bin/env node
// P2-4 验收：PDF 汉字 ToUnicode 兼容字修正
//  1) 单测：兼容码位归一（康熙部首/兼容表意字/兼容补充区）、bfchar/bfrange 改写、非兼容字不动、无兼容字不标记 changed
//  2) 集成：导出 case-A 的真实 PDF（Chrome 打印）→ 自动修正 → pdfplumber 抽文本：
//     无 0x2E80–2FDF / F900–FAFF / 2F800–2FA1F 字符；「基础资金 / 两方案 / 口径 / 方案 A / 收益比例」可搜；单页
//  3) 幂等：修过的 PDF 再修 → changed=false；关闭修复导出的原始 PDF 再修 → changed=true
//  4) 鲁棒：非 PDF / 无 xref / 空文件不崩
//  5) CLI：export.mjs 默认修（--no-pdf-fix 可关）；scripts/fix-pdf.mjs 可单独修已有 PDF
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  normalizeTargetHex,
  normalizeCmapText,
  fixPdfToUnicodeBuffer,
  fixPdfToUnicodeFile,
  findCompatChars,
  isCompatCodePoint,
} from '../lib/pdf-text.mjs';
import { exportFromSvgFile } from '../lib/export.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const TMP = join(ROOT, 'out', '_pdftext-test');
let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra = '') {
  if (cond) { pass++; console.log(`✓ ${name}`); }
  else { fail++; failures.push(name); console.log(`✗ ${name}${extra ? `  ← ${extra}` : ''}`); }
}

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

/* ------------------------------ 1) 单测 ------------------------------ */
{
  const a = normalizeTargetHex('2FA6'); // ⾦ (KANGXI RADICAL GOLD) → 金 U+91D1
  ok(a.changed && a.hex === '91D1', 'normalizeTargetHex: 2FA6 ⾦ → 91D1 金', JSON.stringify(a));
  const b = normalizeTargetHex('2F00'); // ⼀ → 一
  ok(b.changed && b.hex === '4E00', 'normalizeTargetHex: 2F00 ⼀ → 4E00 一', JSON.stringify(b));
  const c = normalizeTargetHex('F900'); // 豈 compatibility → 8C48 豈
  ok(c.changed && c.hex === '8C48', 'normalizeTargetHex: F900 兼容表意字 → 8C48', JSON.stringify(c));
  const d = normalizeTargetHex('4E2D2FA6'); // 中⾦：不碰「中」，只归一「⾦」
  ok(d.changed && d.hex === '4E2D91D1', 'normalizeTargetHex: 多字符目标只改兼容部分（中⾦ → 中金）', JSON.stringify(d));
  const e = normalizeTargetHex('4E2D');
  ok(!e.changed && e.hex === '4E2D', 'normalizeTargetHex: 普通汉字 4E2D 不变', JSON.stringify(e));
  const f = normalizeTargetHex('2EC5'); // ⻅（CJK 部首补充，无 NFKC 分解）→ 见 89C1
  ok(f.changed && f.hex === '89C1', 'normalizeTargetHex: 2EC5 ⻅ → 89C1 见（EquivalentUnifiedIdeograph 兜底）', JSON.stringify(f));
  const g = normalizeTargetHex('2ED3'); // ⻓ → 长 957F
  ok(g.changed && g.hex === '957F', 'normalizeTargetHex: 2ED3 ⻓ → 957F 长', JSON.stringify(g));

  ok(isCompatCodePoint(0x2fa6) && isCompatCodePoint(0xf900) && isCompatCodePoint(0x2f800) && !isCompatCodePoint(0x91d1) && !isCompatCodePoint(0x2e80 - 1),
    'isCompatCodePoint: 三个兼容区 + 边界');

  // bfchar 改写
  const cmap1 = `1 begincodespacerange\n<00> <FF>\nendcodespacerange\n2 beginbfchar\n<01> <4E2D>\n<02> <2FA6>\nendbfchar\nendcmap\n`;
  const r1 = normalizeCmapText(cmap1);
  ok(r1.changed && /<02> <91D1>/.test(r1.text) && /<01> <4E2D>/.test(r1.text) && !/2FA6/.test(r1.text), 'bfchar：只改兼容目标，其余映射保留', r1.text.slice(-120));
  ok(r1.fixes.length === 1 && r1.fixes[0].from === '2FA6' && r1.fixes[0].to === '91D1', 'fixes 报告列出 from/to');
  ok(/2 beginbfchar/.test(r1.text), 'bfchar 数量头正确（2）');

  // 无兼容字：changed=false
  const cmap2 = `1 beginbfchar\n<01> <4E2D>\n<02> <56FD>\nendbfchar\nendcmap\n`;
  const r2 = normalizeCmapText(cmap2);
  ok(!r2.changed && r2.text === cmap2, '无兼容字 → changed=false 且原文不动');

  // 简单 bfrange 展开并归一
  const cmap3 = `1 beginbfrange\n<10> <12> <2F00>\nendbfrange\nendcmap\n`;
  const r3 = normalizeCmapText(cmap3);
  ok(r3.changed && /<10> <4E00>/.test(r3.text) && /<11> <4E28>/.test(r3.text) && /<12> <4E36>/.test(r3.text), 'bfrange：连续区展开后逐项 NFKC 归一（2F00/01/02 → 一/丨/丶 4E00/4E28/4E36）', r3.text);

  // #7：多行 bfrange 逐行展开并归一
  const cmap3m = `2 beginbfrange\n<0001> <0002> <2F00>\n<0003> <0004> <2FA6>\nendbfrange\nendcmap\n`;
  const r3m = normalizeCmapText(cmap3m);
  ok(r3m.changed && r3m.mapCount === 4 && /<0001> <4E00>/.test(r3m.text) && /<0003> <91D1>/.test(r3m.text), '多行 bfrange：逐行展开并修复全部兼容区（4 条映射）', r3m.text);

  // 复杂 bfrange（数组目标）：保留原块，不乱动
  const arrRange = `<20> <21> [<4E2D> <2FA6>]`;
  const cmap4 = `1 beginbfrange\n${arrRange}\nendbfrange\nendcmap\n`;
  const r4 = normalizeCmapText(cmap4);
  ok(!r4.changed && r4.text.includes(arrRange), '数组型 bfrange：保守保留原块不动', r4.text);

  // 大表分块（>100 条）
  let big = '';
  for (let i = 0; i < 130; i++) big += `<${i.toString(16).padStart(4, '0')}> <2F00>\n`;
  const cmap5 = `130 beginbfchar\n${big}endbfchar\nendcmap\n`;
  const r5 = normalizeCmapText(cmap5);
  ok(r5.changed && (r5.text.match(/beginbfchar/g) || []).length === 2 && /100 beginbfchar/.test(r5.text) && /30 beginbfchar/.test(r5.text),
    'bfchar >100 条自动拆成 100 + 30 两块', (r5.text.match(/\d+ beginbfchar/g) || []).join(','));

  // 缺 endcmap 不崩
  const r6 = normalizeCmapText('1 beginbfchar\n<01> <2FA6>\nendbfchar\n');
  ok(!r6.changed, '畸形 CMap（缺 endcmap）原样返回不崩');

  // findCompatChars
  const hits = findCompatChars('金⾦⾦⼀');
  ok(hits.length === 2 && hits.some((x) => x.ch === '⾦' && x.count === 2) && hits.some((x) => x.ch === '⼀'), 'findCompatChars 列残留兼容字符与次数', JSON.stringify(hits));
}

/* ------------------------------ 4) 鲁棒 ------------------------------ */
{
  for (const [name, buf] of [['非 PDF', Buffer.from('hello')], ['空 buffer', Buffer.alloc(0)], ['断头 PDF', Buffer.from('%PDF-1.4\n')], ['坏 xref', Buffer.from('%PDF-1.4\nstartxref\n999999\n%%EOF\n')]]) {
    const r = fixPdfToUnicodeBuffer(buf);
    ok(r.changed === false && Buffer.isBuffer(r.buffer), `鲁棒：${name} → 不崩、原样返回`, JSON.stringify(r.skipped));
  }
}

/* ------------------------------ 2) 集成（真实导出） ------------------------------ */
const svgPath = join(ROOT, 'out', 'case-A.svg');
const rawBase = join(TMP, 'raw', 'case-A');
const raw = exportFromSvgFile(svgPath, { outBase: rawBase, formats: ['pdf'], fixPdfText: false, scale: 2 });
ok(existsSync(raw.files.pdf) && raw.pdfTextFix === undefined, '关闭修复：导出原始 Chrome PDF（pdfTextFix 无）');

// 原始 PDF 用我们的解析器再修 → 应 changed=true（证明缺陷确实来自 Chrome 映射）
const rawFix = fixPdfToUnicodeBuffer(readFileSync(raw.files.pdf));
ok(rawFix.changed === true && rawFix.maps >= 1 && rawFix.fixes.length >= 1, `原始 PDF 检出兼容字映射：${rawFix.maps} 个字体 / ${rawFix.fixes.length} 个目标`, JSON.stringify(rawFix.fixes.slice(0, 8)));
ok(rawFix.fixes.some((f) => f.to === '91D1') && rawFix.fixes.some((f) => f.from === '2FA6' || f.from === '2F00'), '原始 PDF 含 2F00/2FA6 等康熙部首映射');
writeFileSync(join(TMP, 'raw-fixed.pdf'), rawFix.buffer);
const idem = fixPdfToUnicodeBuffer(rawFix.buffer);
ok(idem.changed === false, '幂等：已修 PDF 再修 → changed=false');

// 默认导出（自动修）
const fixedBase = join(TMP, 'fixed', 'case-A');
const fixed = exportFromSvgFile(svgPath, { outBase: fixedBase, formats: ['pdf'], scale: 2 });
ok(fixed.pdfTextFix?.changed === true && existsSync(fixed.files.pdf), '自动修复：exportFromSvgFile 默认修 ToUnicode', JSON.stringify(fixed.pdfTextFix));
ok(fixed.pdfTextFix.skipped.length === 0, '自动修复无 skipped 对象');

// 用 pdfplumber 独立抽取文本（外部校验，不信自己的解析）
function pdfText(file) {
  const py = [
    'import sys, json, logging',
    'logging.disable(logging.CRITICAL)',
    'import pdfplumber',
    'path = sys.argv[1]',
    'out = {"pages": 0, "text": "", "size": None}',
    'with pdfplumber.open(path) as pdf:',
    '    out["pages"] = len(pdf.pages)',
    '    out["size"] = [round(pdf.pages[0].width, 1), round(pdf.pages[0].height, 1)] if pdf.pages else None',
    '    out["text"] = "\\n".join((p.extract_text() or "") for p in pdf.pages)',
    'print(json.dumps(out, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync('python', ['-c', py, file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('pdfplumber 失败：' + (r.stderr || '').slice(0, 300));
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

const rawText = pdfText(raw.files.pdf);
const rawBad = findCompatChars(rawText.text);
ok(rawBad.length > 0, `原始 PDF 抽文本确有兼容字符（${rawBad.length} 种，如 ${rawBad.slice(0, 4).map((x) => `${x.ch}=${x.cp}`).join(' ')}）`, JSON.stringify(rawBad));
ok(!rawText.text.includes('基础资金'), '原始 PDF 搜不到「基础资金」（复现缺陷）');
ok(rawText.text.includes('基础资⾦'), '原始 PDF 里「基础资金」变成「基础资⾦」');

const fixedText = pdfText(fixed.files.pdf);
ok(fixedText.pages === 1, `修复后 PDF 仍为单页（${fixedText.pages}）`);
ok(fixedText.size && Math.abs(fixedText.size[0] - rawText.size[0]) < 0.5 && Math.abs(fixedText.size[1] - rawText.size[1]) < 0.5, `页面尺寸不变 ${JSON.stringify(fixedText.size)} vs ${JSON.stringify(rawText.size)}`);
ok(findCompatChars(fixedText.text).length === 0, '修复后 0 个兼容字符', JSON.stringify(findCompatChars(fixedText.text)));
for (const kw of ['基础资金', '两方案', '口径', '方案 A', '收益比例', '渠道独占']) {
  ok(fixedText.text.includes(kw), `修复后文本可搜「${kw}」`);
}
ok(fixedText.text.length === rawText.text.length, '修复不增删文字（字符数一致）', `${fixedText.text.length} vs ${rawText.text.length}`);

// 与原始 PDF 渲染对比：只改字符映射，不改页面内容流
const rawStreams = readFileSync(raw.files.pdf).toString('latin1');
const fixStreams = readFileSync(fixed.files.pdf).toString('latin1');
ok(rawStreams.includes('/ToUnicode') && fixStreams.includes('/ToUnicode'), '两个 PDF 都有 /ToUnicode 映射');
ok(!/2FA6/.test(fixStreams), '修复后的 PDF 字节中已无 2FA6 目标映射');

// 用例 G：部首补充区（⻅ U+2EC5，无 NFKC 分解 → 靠 EquivalentUnifiedIdeograph 表回正）
{
  const gBase = join(TMP, 'G', 'case-G');
  const gr = exportFromSvgFile(join(ROOT, 'out', 'case-G.svg'), { outBase: gBase, formats: ['pdf'], scale: 2 });
  const gt = pdfText(gr.files.pdf);
  ok(gr.pdfTextFix?.changed === true && findCompatChars(gt.text).length === 0, '用例 G：部首补充区（⻅）也修干净，0 兼容字符', JSON.stringify(findCompatChars(gt.text)));
  ok(gt.text.includes('分口径见评估表'), '用例 G：可搜「分口径见评估表」（原文 ⻅ 已回正为 见）');
  ok(gr.pdfTextFix.fixes.some((x) => x.from === '2EC5' && x.to === '89C1'), '用例 G：fixes 记录 2EC5→89C1', JSON.stringify(gr.pdfTextFix.fixes));
}

/* ------------------------------ 5) CLI ------------------------------ */
{
  const cliOut = join(TMP, 'cli');
  const r = spawnSync(process.execPath, ['scripts/export.mjs', svgPath, '--out', cliOut, '--no-pptx', '--no-png'], { cwd: ROOT, encoding: 'utf8' });
  let j = null;
  try { j = JSON.parse(r.stdout); } catch { /* ignore */ }
  ok(r.status === 0 && j?.pdfTextFix?.changed === true, 'CLI export.mjs 默认修复（JSON 带 pdfTextFix）', (r.stderr || '').slice(0, 200));
  ok(existsSync(join(cliOut, 'case-A.pdf')) && existsSync(join(cliOut, 'case-A.text.svg')), 'CLI 产出 .pdf 与 .text.svg');

  // --no-pdf-fix 能关
  const cliOut2 = join(TMP, 'cli-raw');
  const r2 = spawnSync(process.execPath, ['scripts/export.mjs', svgPath, '--out', cliOut2, '--no-pptx', '--no-png', '--no-pdf-fix'], { cwd: ROOT, encoding: 'utf8' });
  let j2 = null;
  try { j2 = JSON.parse(r2.stdout); } catch { /* ignore */ }
  ok(r2.status === 0 && j2?.pdfTextFix === undefined, 'CLI --no-pdf-fix 关闭修复');
  const rawFix2 = fixPdfToUnicodeBuffer(readFileSync(join(cliOut2, 'case-A.pdf')));
  ok(rawFix2.changed === true, '--no-pdf-fix 的产物确实是未修复的原始 PDF');

  // 单独的修 PDF CLI（就地修已有文件）
  copyFileSync(join(cliOut2, 'case-A.pdf'), join(TMP, 'standalone.pdf'));
  const r3 = spawnSync(process.execPath, ['scripts/fix-pdf.mjs', join(TMP, 'standalone.pdf')], { cwd: ROOT, encoding: 'utf8' });
  ok(r3.status === 0 && /changed.*true|已修复|✓/.test(r3.stdout), 'scripts/fix-pdf.mjs 可单独修已有 PDF', (r3.stdout + r3.stderr).slice(0, 200));
  const t3 = pdfText(join(TMP, 'standalone.pdf'));
  ok(findCompatChars(t3.text).length === 0 && t3.text.includes('两方案'), '单独修后的 PDF 文本无兼容字、可搜「两方案」');
  // 再跑一次：无改动
  const r4 = spawnSync(process.execPath, ['scripts/fix-pdf.mjs', join(TMP, 'standalone.pdf')], { cwd: ROOT, encoding: 'utf8' });
  ok(r4.status === 0 && /changed.*false|无需修复/.test(r4.stdout), 'scripts/fix-pdf.mjs 二次运行报告无需修复', r4.stdout.slice(0, 160));
}

/* ------------------------------ 汇总 ------------------------------ */
rmSync(TMP, { recursive: true, force: true });
console.log(`\nP2-4 验收：${pass} 通过 / ${fail} 未通过`);
if (fail) { console.log('未通过：\n' + failures.map((x) => ' - ' + x).join('\n')); process.exit(1); }
console.log('✓ 全部通过');
