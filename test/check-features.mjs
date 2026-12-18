// 6 项新增体验功能验收：
//  1) PPTX 标准 16:9 安全版心模式（OOXML sldSz=13.333×7.5in，底图与文本框落在安全区内）
//  2) Top3 并排预览页（一次渲染 3 张图 + 选型理由 + 选用/否决命令）
//  3) 统一输入（结构化 JSON / CSV / Markdown 表格直接出图）
//  4) 信息密度前置检查（超限告警 density-high，不拦截校验也不触发 footnote-required）
//  5) 场景配置包 profiles/（list / load / external-pitch 严格脚注与配色）
//  6) 统一入口 scripts/ig.mjs 与精简版 SKILL.md
import { readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { unzipSync, strFromU8 } from 'fflate';
import { exportPptx, slideSizeFor } from '../lib/pptx.mjs';
import { renderTop3Preview } from '../lib/preview.mjs';
import { checkDensity } from '../lib/density.mjs';
import { normalizeCase, tableToCase } from '../lib/input.mjs';
import { listProfiles, loadProfile, resolveProfileStyle } from '../lib/profiles.mjs';
import { loadStyle } from '../lib/render.mjs';
import { makeCase } from '../scripts/make.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = join(ROOT, 'out', '_features-check');
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

let pass = 0;
let fail = 0;
const ok = (cond, label, extra = '') => {
  if (cond) { pass++; console.log(`PASS  ${label}`); }
  else { fail++; console.log(`FAIL  ${label}${extra ? ' — ' + extra : ''}`); }
};

const catalog = JSON.parse(readFileSync(join(ROOT, 'lib/catalog.json'), 'utf8'));
const cases = JSON.parse(readFileSync(join(ROOT, 'test/cases.json'), 'utf8'));
const caseA = cases.find((c) => c.id === 'A');
const style = loadStyle();

try {
  // 1) PPTX 16:9 安全版心
  const s16 = slideSizeFor('0 0 600 800', { layout: '16:9' });
  ok(Math.abs(s16.width - 13.333) < 1e-6 && Math.abs(s16.height - 7.5) < 1e-6 && s16.contentBox.y >= 1.09 && s16.contentBox.y + s16.contentBox.h <= 7.11, '16:9 版心尺寸计算正确', JSON.stringify(s16.contentBox));

  const svgA = readFileSync(join(ROOT, 'out/case-A.svg'), 'utf8');
  const pptx16 = join(TMP, 'case-A-16x9.pptx');
  const pr = await exportPptx({ svg: svgA, outFile: pptx16, layout: '16:9', title: '16:9 测试' });
  const zip = unzipSync(new Uint8Array(readFileSync(pptx16)));
  const presXml = strFromU8(zip['ppt/presentation.xml']);
  const slideXml = strFromU8(zip['ppt/slides/slide1.xml']);
  const sz = presXml.match(/<p:sldSz cx="(\d+)" cy="(\d+)"/);
  ok(!!sz && Math.abs(Number(sz[1]) / 914400 - 13.333) < 0.01 && Math.abs(Number(sz[2]) / 914400 - 7.5) < 0.01, '16:9 PPTX OOXML sldSz 为 13.333×7.5in', sz ? sz[0] : 'missing');
  const spOffs = [...slideXml.matchAll(/<p:sp>[\s\S]*?<a:off x="(-?\d+)" y="(-?\d+)"\/>/g)].map((m) => ({ x: Number(m[1]) / 914400, y: Number(m[2]) / 914400 }));
  ok(spOffs.length === pr.textCount && spOffs.every((o) => o.y >= 1.0 && o.y <= 7.2 && o.x >= 0.5 && o.x <= 12.8), '16:9 PPTX 所有原生文本框落在安全区内', `minY=${Math.min(...spOffs.map((o) => o.y)).toFixed(2)} maxY=${Math.max(...spOffs.map((o) => o.y)).toFixed(2)}`);

  // 2) Top3 并排预览
  const pv = await renderTop3Preview(caseA, { catalog, style, outDir: TMP });
  ok(pv.candidates.length === 3 && pv.candidates.every((c) => c.ok && c.svg.includes('<svg')), 'Top3 预览成功渲染 3 个候选模板', pv.candidates.map((c) => c.id).join(', '));
  ok(existsSync(pv.file) && pv.html.includes('Top 1') && pv.html.includes('veto add') && pv.html.includes(pv.candidates[1].id), 'preview-A.html 含 3 张图与选用/否决命令');

  // 3) 统一输入（结构化 JSON / CSV / Markdown 表格）
  const structCase = normalizeCase({
    id: 'struct1',
    title: '四个季度增长',
    kind: 'series',
    items: [
      { label: 'Q1', value: '120' },
      { label: 'Q2', value: '150' },
      { label: 'Q3', value: '180' },
      { label: 'Q4', value: '220' },
    ],
    footnote: { source: '财务台账', period: '2026Q1–Q4' },
  });
  const rStruct = await makeCase(structCase, { catalog, style });
  ok(rStruct.validation.ok && rStruct.template.id === 'chart-line-plain-text', '结构化 JSON 免手写 DSL 自动推断 trend 并渲染通过', rStruct.template.id);

  const mdTable = '# 两方案条件对照\n| 维度 | 方案甲 | 方案乙 |\n|---|---|---|\n| 预算 | 500万 | 400万 |\n| 周期 | 2年 | 3年 |\n';
  const mdCase = tableToCase(mdTable, { filePath: 'demo.md' });
  const rMd = await makeCase({ ...mdCase, footnote: { source: '内部表', period: '2026' } }, { catalog, style });
  ok(mdCase.intent === 'compare' && rMd.validation.ok && rMd.sel.family === 'compare', 'Markdown 3 列表格自动识别为双侧对比并渲染通过', rMd.template.id);

  const csvText = '渠道,收入\n华东,320\n华南,260\n华北,190\n西南,140\n';
  const csvCase = tableToCase(csvText, { filePath: 'sales.csv', intent: 'composition' });
  const rCsv = await makeCase({ ...csvCase, footnote: { source: '销售表', period: '2026' } }, { catalog, style });
  ok(rCsv.validation.ok && rCsv.template.id === 'chart-pie-donut-compact-card', 'CSV 表格指定 composition 自动选饼图并渲染通过', rCsv.template.id);

  // 4) 信息密度前置检查
  const cleanD = checkDensity({ family: 'list', dataBlock: cases.find((c) => c.id === 'H').data });
  ok(cleanD.ok && cleanD.warnings.length === 0, '正常密度用例（H）通过密度检查');
  const denseCase = normalizeCase({
    id: 'dense',
    title: '超密测试',
    kind: 'list',
    items: Array.from({ length: 8 }, (_, i) => ({
      label: `第${i + 1}条非常长的重点事项标题`,
      desc: '这是一段非常冗长且超过二十四个字建议长度上限的详细说明文字内容',
    })),
    footnote: { source: '测试', period: '2026' },
  });
  const rDense = await makeCase(denseCase, { catalog, style, requireFootnote: true });
  ok(rDense.validation.ok && rDense.warnings.some((w) => w.code === 'density-high'), '超密用例触发 density-high 告警，但不阻断校验且不被 --require-footnote 误杀', JSON.stringify(rDense.warnings.map((w) => w.code)));

  // 5) 场景配置包 profiles/
  const profs = listProfiles();
  ok(profs.length >= 3 && ['corp-report', 'external-pitch', 'social-card'].every((id) => profs.some((p) => p.id === id)), '内置 3 套场景配置（corp-report / external-pitch / social-card）', profs.map((p) => p.id).join(','));
  const extProf = loadProfile('external-pitch');
  const extStyle = resolveProfileStyle(extProf);
  ok(extStyle.paletteId === 'pantone-2025-mocha-mousse' && extProf.pptx?.layout === '16:9' && extProf.requireFootnote === true, 'external-pitch 配置解析正确');
  const rProfFail = await makeCase({ ...caseA, footnote: null }, { catalog, profile: 'external-pitch', noFootnote: true });
  ok(!rProfFail.validation.ok && rProfFail.validation.issues.some((i) => i.code === 'footnote-required'), 'external-pitch 自动开启严格脚注校验（缺脚注拦截）');

  // 6) 统一入口 scripts/ig.mjs + 精简 SKILL.md
  const igHelp = spawnSync(process.execPath, [join(ROOT, 'scripts/ig.mjs'), '--help'], { encoding: 'utf8' });
  ok(igHelp.status === 0 && igHelp.stdout.includes('preview') && igHelp.stdout.includes('profile'), 'ig.mjs --help 正常列出全部子命令');
  const igProf = spawnSync(process.execPath, [join(ROOT, 'scripts/ig.mjs'), 'profile', 'list'], { encoding: 'utf8' });
  ok(igProf.status === 0 && igProf.stdout.includes('corp-report'), 'ig.mjs profile list 正常执行');
  const skillLines = readFileSync(join(ROOT, 'SKILL.md'), 'utf8').split(/\r?\n/).length;
  ok(skillLines <= 150 && existsSync(join(ROOT, 'references/architecture.md')), `SKILL.md 已精简至 ${skillLines} 行（≤150）且 references/architecture.md 存在`);
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

console.log(`\n新功能验收：${pass} 通过，${fail} 未通过`);
if (fail) process.exit(1);
