// PPTX 导出层验收（P2-3）：
//  1) 对 A（compare-cn 胶囊+VS 徽，竖版）/ J（瀑布含负值+多行脚注）/ O（步骤，箭头带 rotate(0)）各导出一份 .pptx
//  2) 解压 ZIP 校验 OOXML：1 页、sldSz 与版面一致、底图 PNG 真实像素=声明尺寸、每个文字都成了 txBox 文本框（<a:t> 文本 = SVG 文字）
//  3) 负向：NaN transform 按浏览器行为忽略并告警；非法颜色回退；svg-nan 校验生效
// 用法：node test/check-pptx.mjs
import { readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import { makeCase } from '../scripts/make.mjs';
import { loadStyle } from '../lib/render.mjs';
import { exportPptx, collectSvgTexts, parseTransform, pptxColor, slideSizeFor } from '../lib/pptx.mjs';
import { validateOutput } from '../lib/validate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = join(root, 'out', '_pptx-check');
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });

let pass = 0;
let fail = 0;
const ok = (cond, name, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};
const escXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
const style = loadStyle();

// 基本单元
console.log('基础：transform / 颜色 / 版面');
const bad = parseTransform('translate(45, NaN)');
ok(bad.warnings.length > 0 && bad.m[4] === 0 && bad.m[5] === 0, 'translate(45, NaN) → 忽略整条 attr（与浏览器一致）并告警', JSON.stringify(bad));
const rot0 = parseTransform('translate(192.5, 79.5)rotate(0 12.5 12.5)');
ok(rot0.warnings.length === 0 && Math.abs(rot0.m[4] - 192.5) < 1e-9 && Math.abs(rot0.m[5] - 79.5) < 1e-9, 'translate + rotate(0) 合成正确且不告警', JSON.stringify(rot0));
ok(pptxColor('#abc') === 'AABBCC' && pptxColor('#1f3a5f') === '1F3A5F' && pptxColor('rgb(255, 0, 16)') === 'FF0010' && pptxColor('url(#x)') === '333333', '颜色归一化（3 位/6 位/rgb/url 回退）');
const ssWide = slideSizeFor('0 0 1200 600');
ok(Math.abs(ssWide.width - 13.333) < 1e-6 && Math.abs(ssWide.height - 6.6665) < 1e-3, '横版 2:1 → 13.333 × 6.667 in', JSON.stringify(ssWide));
const ssTall = slideSizeFor('-20 -20 526 667.03');
ok(Math.abs(ssTall.height - 7.5) < 1e-6 && ssTall.width < 7.5, '竖版 → 高 7.5 in、宽按比例', JSON.stringify(ssTall));
// #11: <text> 自身 transform 也必须累加
const selfTf = collectSvgTexts('<svg viewBox="0 0 200 200"><g transform="translate(10, 20)"><text x="5" y="10" transform="translate(30, 80)">自变换</text></g></svg>');
ok(selfTf.items.length === 1 && Math.abs(selfTf.items[0].x - 45) < 1e-6 && Math.abs(selfTf.items[0].y - 110) < 1e-6, '<text> 自身 transform 叠加祖先矩阵（x=45, y=110）', JSON.stringify(selfTf.items[0]));

// 负向：NaN SVG 被校验拦住
const nanIssue = validateOutput({
  template: { dataKeys: ['values'], supportsValue: true },
  dataBlock: 'data\n  values\n    - label A\n      value 1',
  svg: '<svg viewBox="0 0 10 10"><rect x="0" y="NaN" width="10" height="NaN" /></svg>',
});
ok(nanIssue.ok === false && nanIssue.issues.some((i) => i.code === 'svg-nan'), '校验 svg-nan：NaN 几何直接判不通过');

for (const id of ['A', 'E', 'J', 'O']) {
  const c = cases.find((x) => x.id === id);
  console.log(`\n用例 ${id} · ${c.name}`);
  const notes = `讲稿备注测试：${c.name}`;
  const m = await makeCase(c, { outDir: join(tmpDir, 'make'), style });
  ok(m.validation.ok && m.warnings.length === 0 && !/NaN/.test(m.svg), 'makeCase 产物校验通过、无告警、无 NaN');

  const outFile = join(tmpDir, `case-${id}.pptx`);
  const pr = await exportPptx({ svg: m.svg, viewBox: m.viewBox, outFile, bg: m.style.colorBg || '#FFFFFF', title: c.name, notes });
  ok(existsSync(outFile) && pr.warnings.length === 0, '生成 .pptx 且无告警', JSON.stringify(pr.warnings));
  ok(pr.textCount > 0 && pr.textCount === pr.boxes.length && pr.lines >= pr.textCount, `文本框 ${pr.textCount} 个 / 文字行 ${pr.lines} 行`);

  const zip = unzipSync(new Uint8Array(readFileSync(outFile)));
  const names = Object.keys(zip);
  const slideXml = strFromU8(zip['ppt/slides/slide1.xml']);
  const presXml = strFromU8(zip['ppt/presentation.xml']);
  ok(['[Content_Types].xml', 'ppt/presentation.xml', 'ppt/slides/slide1.xml', 'ppt/slideMasters/slideMaster1.xml'].every((n) => names.includes(n)), 'OOXML 必需部件齐全');
  ok((slideXml.match(/<p:sp>/g) || []).length === pr.textCount && (slideXml.match(/<p:txBody>/g) || []).length === pr.textCount, `<p:sp> 与 <p:txBody> 均为 ${pr.textCount}（全是文本框）`);
  ok((slideXml.match(/txBox="1"/g) || []).length === pr.textCount, '每个形状都标了 txBox="1"（原生文本框）');
  ok((slideXml.match(/<p:pic>/g) || []).length === 1, '底图恰好 1 张 <p:pic>');

  // sldSz 与版面一致（EMU）
  const sz = presXml.match(/<p:sldSz cx="(\d+)" cy="(\d+)"/);
  const wantCx = Math.round(pr.slide.width * 914400);
  const wantCy = Math.round(pr.slide.height * 914400);
  ok(!!sz && Math.abs(Number(sz[1]) - wantCx) <= 1000 && Math.abs(Number(sz[2]) - wantCy) <= 1000, `sldSz ≈ ${wantCx}×${wantCy} EMU（${pr.slide.width}×${pr.slide.height} in）`, sz ? sz[0] : 'missing');

  // 底图 PNG：真实像素 = 声明尺寸；不含任何 <a:t> 文本残留
  const mediaKey = names.find((n) => /^ppt\/media\/image[^/]*\.png$/.test(n));
  ok(!!mediaKey, '底图内嵌为 PNG', mediaKey || names.filter((n) => n.startsWith('ppt/media')).join(','));
  if (mediaKey) {
    const dim = pngSize(Buffer.from(zip[mediaKey]));
    ok(dim.w === pr.image.pxWidth && dim.h === pr.image.pxHeight, `底图 ${dim.w}×${dim.h} px（viewBox × ${pr.image.scale} 级清晰度）`, JSON.stringify(dim));
    ok(dim.w >= 1000, `底图分辨率 ≥ 1000px 宽（高倍清晰）`);
  }

  // SVG 里的每一行文字都要能在 slide1.xml 的 <a:t> 里找到（不丢字、不重复丢）
  const xmlTexts = [...slideXml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((x) => x[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
  const wantLines = pr.boxes.flatMap((b) => b.text);
  const joined = xmlTexts.join('\n');
  const lost = wantLines.filter((l) => !joined.includes(l));
  ok(lost.length === 0, `SVG 的 ${wantLines.length} 行文字全部进了 PPTX 文本框`, lost.slice(0, 3).join(' | '));
  ok(xmlTexts.length === pr.lines, `<a:t> 数量 ${xmlTexts.length} = 行数 ${pr.lines}`);
  ok(!/NaN/.test(slideXml), 'slide1.xml 无 NaN');
  // 文字样式抽查：字号/颜色/粗体来自 SVG
  const firstBold = pr.boxes.find((b) => b.bold && b.text[0] === '方案 A');
  if (id === 'A') {
    ok(!!firstBold && slideXml.includes('val="FFFFFF"') && slideXml.includes('b="1"'), 'compare-cn 胶囊文字：白色加粗');
    ok(joined.includes('方案 A') && joined.includes('方案 B') && joined.includes('VS'), '双方名称与 VS 都在原生文本框里');
  }
  if (id === 'E') {
    const multi = pr.boxes.filter((b) => b.text.length > 1);
    ok(multi.length > 0 && multi.some((b) => b.text.includes('万')), `折行文字按 <tspan> 拆成 ${multi.length} 个多行文本框（同一框内多段）`, JSON.stringify(multi.map((b) => b.text)));
    ok(joined.includes('万'), '折行后的「万」没有丢');
  }
  ok(joined.includes('数据来源'), '脚注文字是原生文本框（可改「来源/时间/口径」）');

  // 备注页
  const noteKey = names.find((n) => /^ppt\/notesSlides\/notesSlide1\.xml$/.test(n));
  ok(!!noteKey && strFromU8(zip[noteKey]).includes(escXml(notes).slice(0, 20)), '讲稿备注写入备注页（notesSlide1.xml）');

  // 文本位置合理性：都在页面内（允许少量溢出，中心必须在页内）
  const outside = pr.boxes.filter((b) => !(b.x + b.w / 2 > 0 && b.x + b.w / 2 < pr.slide.width && b.y + b.h / 2 > 0 && b.y + b.h / 2 < pr.slide.height));
  ok(outside.length === 0, '所有文本框中心都落在幻灯片内', outside.map((b) => b.text[0]).join(','));

  // 独立于实现的 OOXML 坐标检查：直接读 slide1.xml 的 <p:sp> 内 <a:off x/y>（EMU），防全员堆顶回归（#1）
  const spCoords = [...slideXml.matchAll(/<p:sp>[\s\S]*?<a:off x="(-?\d+)" y="(-?\d+)"\/>[\s\S]*?<p:txBody>([\s\S]*?)<\/p:txBody>[\s\S]*?<\/p:sp>/g)].map((m) => ({
    xIn: Number(m[1]) / 914400,
    yIn: Number(m[2]) / 914400,
    text: [...m[3].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => t[1]).join(''),
  }));
  const bodyCoords = spCoords.filter((s) => !/数据来源|统计时间|指标定义|备注/.test(s.text));
  const minY = Math.min(...spCoords.map((s) => s.yIn));
  const maxY = Math.max(...spCoords.map((s) => s.yIn));
  ok(maxY - minY > 0.6 * pr.slide.height, `OOXML 文本框纵向跨度 ${(maxY - minY).toFixed(2)}in > 60% 页高（${(0.6 * pr.slide.height).toFixed(2)}in）`);
  const bodyYs = bodyCoords.map((s) => s.yIn);
  const bodySpan = Math.max(...bodyYs) - Math.min(...bodyYs);
  ok(bodySpan > 0.3 * pr.slide.height, `OOXML 正文框纵向跨度 ${bodySpan.toFixed(2)}in > 30% 页高（非全员堆顶）`);
  if (id === 'A') {
    const leftLabels = ['基础资金', '收益比例', '合作期', '渠道独占'].map((kw) => spCoords.find((s) => s.text === kw && s.xIn < pr.slide.width / 2));
    const ordered = leftLabels.every(Boolean) && leftLabels.every((s, idx) => idx === 0 || s.yIn > leftLabels[idx - 1].yIn + 0.3);
    ok(ordered, '用例 A 左侧 4 行条目在 OOXML 中纵向严格递增且间距 > 0.3in', leftLabels.map((s) => (s ? `${s.text}@${s.yIn.toFixed(2)}in` : 'miss')).join(' → '));
  }
}

rmSync(tmpDir, { recursive: true, force: true });
console.log(`\n${fail ? 'FAIL' : 'PASS'}：${pass} 通过，${fail} 未通过`);
if (fail) process.exit(1);
