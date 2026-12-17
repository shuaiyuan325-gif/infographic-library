// 字体层验收：
//  1) register-font.mjs 能为本地 TTF 生成度量并写入 Style（--style 临时副本，不动正式 style.json）
//  2) 换字体渲染用例 A：无「Font family not registered」告警、校验通过、SVG font-family 正确
//  3) 导出 PNG/PDF：@font-face 内嵌 base64 生效（PDF BaseFont 是内嵌的该字体，不是回退字体）
//  4) 只写 fontFamily 不注册度量：明确报错并指路 register-font.mjs（不会悄悄截断标题）
// 环境要求：本机找得到测试字体（默认 C:/Windows/Fonts/Deng.ttf；可用 TEST_FONT=<ttf路径> 指定），找不到则跳过并返回 0
// 用法：node test/check-font.mjs
import { readFileSync, existsSync, mkdirSync, copyFileSync, rmSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeCase } from '../scripts/make.mjs';
import { exportFiles } from '../lib/export.mjs';
import { fontFaceCss } from '../lib/fonts.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'out', 'font-check');
mkdirSync(outDir, { recursive: true });
const fontFile = process.env.TEST_FONT || 'C:/Windows/Fonts/Deng.ttf';
if (!existsSync(fontFile)) {
  console.log(`SKIP 找不到测试字体 ${fontFile}（设置 TEST_FONT 指定任意 TTF/OTF）`);
  process.exit(0);
}

const catalog = JSON.parse(readFileSync(join(root, 'lib/catalog.json'), 'utf8'));
const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
const caseA = cases.find((c) => c.id === 'A');

let fails = 0;
const ok = (cond, label, extra = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`); };

// 记录测试前 lib/font-metrics 状态，结束后还原（字体度量是用户本机生成物，不随 skill 分发）
const metricsDir = join(root, 'lib/font-metrics');
const readdirSafe = (d) => (existsSync(d) ? readdirSync(d) : []);
const before = new Set(readdirSafe(metricsDir));

// 1) 用临时 style 副本注册测试字体
const stylePath = join(outDir, '_style.json');
copyFileSync(join(root, 'style.json'), stylePath);
const regOut = execFileSync(process.execPath, [join(root, 'scripts/register-font.mjs'), fontFile, '--family', 'IGTestFont', '--write', '--style', stylePath], { encoding: 'utf8' });
const reg = JSON.parse(regOut);
ok(reg.style?.fontFamily === 'IGTestFont' && reg.metrics?.regular?.glyphs > 1000, 'register-font 生成度量并写入临时 style', `glyphs=${reg.metrics?.regular?.glyphs} hasCJK=${reg.metrics?.regular?.hasCJK}`);

// 2) 渲染：捕获告警，确认没有 measury「not registered」
const warns = [];
const origWarn = console.warn;
console.warn = (...a) => { warns.push(a.join(' ')); };
let rA;
try {
  rA = await makeCase(caseA, { outDir, catalog, stylePath });
} finally {
  console.warn = origWarn;
}
ok(rA.font?.registered === true, 'makeCase 自动注册自定义字体度量', JSON.stringify(rA.font));
ok(rA.validation.ok && !warns.some((w) => /not registered/i.test(w)), '无「Font family not registered」告警且校验通过', warns.join(' | ') || 'warnings=0');
ok(/font-family="IGTestFont"/.test(rA.svg), 'SVG 主题 font-family 写为 IGTestFont');

// 3) 导出：PNG/PDF 内嵌该字体（检查 PDF 内嵌字体名，而非系统回退字体）
const css = fontFaceCss(rA.style, { embed: true });
ok(/@font-face\{font-family:"IGTestFont";src:url\("data:font\/ttf;base64,/.test(css), '@font-face 以 base64 内嵌字体文件', `css=${Math.round(css.length / 1024)}KB`);
const exp = exportFiles({ svg: rA.svg, viewBox: rA.viewBox, outBase: join(outDir, 'case-A'), bg: '#FFFFFF', scale: 2, formats: ['svg', 'png', 'pdf'], fontFace: css });
const pdfRaw = readFileSync(exp.files.pdf).toString('latin1');
const baseFonts = [...new Set(pdfRaw.match(/\/BaseFont\s*\/[A-Za-z0-9+\-,]+/g) || [])].join(' ');
const fontInternal = reg.font.postscriptName;
ok(baseFonts.includes(fontInternal), '导出 PDF 内嵌的是文档字体（BaseFont）', baseFonts);
ok(exp.stats.leftover === 0 && exp.stats.warnings.length === 0, '导出的 text.svg 无 foreignObject 残留');
ok(existsSync(join(outDir, 'case-A.html')) && readFileSync(join(outDir, 'case-A.html'), 'utf8').includes('@font-face'), '预览 HTML 注入 @font-face');

// 4) 只配 fontFamily 不配度量：必须明确报错
let errMsg = '';
try {
  await makeCase(caseA, { catalog, style: { colorPrimary: '#1F3A5F', colorBg: '#FFFFFF', palette: ['#1F3A5F', '#C8553D'], name: 'bad', fontFamily: 'NoMetricFont' } });
} catch (e) { errMsg = e.message; }
ok(/register-font\.mjs/.test(errMsg), '未注册度量的 fontFamily 会报错并指路', errMsg.slice(0, 60));

// 清理测试生成的度量文件（保留测试前已有的文件）与临时输出目录
for (const f of readdirSafe(metricsDir)) {
  if (!before.has(f)) rmSync(join(metricsDir, f), { force: true });
}
rmSync(outDir, { recursive: true, force: true });

console.log(fails ? `\n${fails} 项未通过` : '\n字体层验收全部通过');
if (fails) process.exitCode = 1;
