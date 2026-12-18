// 对比度校验验收（P2-6）：
//  1) contrast()/relativeLuminance() 数值正确（黑白 21:1、对称、3 位 hex、非法色值报错）
//  2) 阈值与脚注灰常量同源（FOOTNOTE_COLORS === FOOTNOTE_DEFAULTS）
//  3) 13 套配色逐套有读数；antv 主色 3.67:1 判不达标，其余 12 套主色+脚注达标
//  4) 深底自动换浅灰脚注、自定义亮色/深底主色能判不合格
//  5) makeCase 对不达标配色出 contrast-low 告警（默认配色 0 告警）
//  6) out/palettes.html 产物同步：13 张卡有读数、不合格卡片标红
// 用法：node test/check-contrast.mjs（需先 node scripts/build-palettes-page.mjs 生成页）
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  contrast,
  relativeLuminance,
  contrastAudit,
  auditPalette,
  footnoteColorFor,
  isDarkBg,
  CONTRAST_THRESHOLDS,
  FOOTNOTE_COLORS,
  loadPalettes,
} from '../lib/palettes.mjs';
import { FOOTNOTE_DEFAULTS } from '../lib/footnote.mjs';
import { styleFromColors } from '../lib/palettes.mjs';
import { makeCase } from '../scripts/make.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const htmlFile = join(root, 'out/palettes.html');

let fails = 0;
const ok = (cond, label, extra = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`);
};
const near = (a, b, eps = 0.011) => Math.abs(a - b) <= eps;
const throws = (fn) => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};

/* ------------------------------ 1) 对比度数学 ------------------------------ */
ok(contrast('#000000', '#FFFFFF') === 21, '黑白对比度 = 21:1', String(contrast('#000000', '#FFFFFF')));
ok(contrast('#FFFFFF', '#FFFFFF') === 1, '同色对比度 = 1:1');
ok(contrast('#1F3A5F', '#FFFFFF') === contrast('#FFFFFF', '#1F3A5F'), '对比度顺序无关');
ok(contrast('#fff', '#000') === 21 && contrast('#FFF', '#fff') === 1, '3 位 / 大写 hex 同样解析');
ok(near(relativeLuminance('#FFFFFF'), 1, 1e-9) && relativeLuminance('#000000') === 0, '相对亮度：白 1 / 黑 0');
ok(near(contrast('#1783FF', '#FFFFFF'), 3.67) && near(contrast('#59636E', '#FFFFFF'), 6.11), '已知读数：#1783FF→3.67、#59636E→6.11');
ok(contrast('#767676', '#FFFFFF') >= 4.5 && contrast('#777777', '#FFFFFF') < 4.5, 'WCAG 边界：#767676 过 4.5、#777777 不过（4.54 / 4.48）', `${contrast('#767676', '#FFFFFF')} / ${contrast('#777777', '#FFFFFF')}`);
ok(throws(() => contrast('#12', '#FFFFFF')) && throws(() => contrast('red', '#FFFFFF')) && throws(() => relativeLuminance('')), '非法色值直接报错（不静默返回 1）');
ok(CONTRAST_THRESHOLDS.primary === 4.5 && CONTRAST_THRESHOLDS.footnote === 4.5 && CONTRAST_THRESHOLDS.graphic === 3, '阈值：主色 4.5 / 脚注 4.5（AA 正文）/ 图形 3');
ok(FOOTNOTE_COLORS.light === FOOTNOTE_DEFAULTS.color && FOOTNOTE_COLORS.dark === FOOTNOTE_DEFAULTS.darkColor, '脚注灰常量与 FOOTNOTE_DEFAULTS 同源', `${FOOTNOTE_COLORS.light} / ${FOOTNOTE_COLORS.dark}`);
ok(isDarkBg('#16242C') && !isDarkBg('#FFFFFF') && !isDarkBg('#F0EEE9') && footnoteColorFor('#16242C') === FOOTNOTE_COLORS.dark && footnoteColorFor('#FFFFFF') === FOOTNOTE_COLORS.light, '深底判定 → 脚注自动换浅灰');
// #6 回归：中灰背景动态回退，确保对比度 ≥ 4.5:1（不再跌到 1.6:1）
ok(['#9E9E9E', '#B0B0B0', '#767676'].every((bg) => contrast(footnoteColorFor(bg), bg) >= 4.5), '中灰底色动态回退高对比度脚注色（均 ≥ 4.5:1）', ['#9E9E9E', '#B0B0B0', '#767676'].map((bg) => `${bg}→${footnoteColorFor(bg)}(${contrast(footnoteColorFor(bg), bg)})`).join(' '));

/* ------------------------------ 2) 13 套配色逐套读数 ------------------------------ */
const { list } = loadPalettes();
const audits = list.map((p) => ({ p, ca: auditPalette(p) }));
ok(list.length === 13 && audits.length === 13, '13 套配色全部有对比度读数', `${audits.length} 套`);
ok(
  audits.every(({ p, ca }) => Number.isFinite(ca.primary.ratio) && ca.primary.ratio >= 1 && ca.primary.ratio <= 21 && Number.isFinite(ca.footnote.ratio) && ca.footnote.ratio >= 1 && ca.graphics.length === p.palette.length && ca.minGraphic),
  '每套都有主色 / 脚注 / 每个数据色读数',
);
const badOnes = audits.filter(({ ca }) => !ca.ok).map(({ p, ca }) => `${p.id}:${ca.failures.join('+')}`);
ok(badOnes.length === 1 && badOnes[0] === 'antv:primary', '仅 antv 主色不达标（3.67:1 < 4.5），其余 12 套主色+脚注达标', badOnes.join(',') || '0');
ok(audits.every(({ ca }) => ca.footnote.pass && ca.footnote.ratio >= 4.5), '全部脚注对比度 ≥ 4.5（WCAG AA）', String(Math.min(...audits.map(({ ca }) => ca.footnote.ratio))));
const antv = audits.find(({ p }) => p.id === 'antv');
ok(antv && !antv.ca.primary.pass && near(antv.ca.primary.ratio, 3.67) && antv.ca.lowGraphics.length === 8, 'antv：主色 3.67 不达标 + 8 个数据色 < 3 告警', antv ? `${antv.ca.primary.ratio} / low=${antv.ca.lowGraphics.length}` : '');
const navy = audits.find(({ p }) => p.id === 'report-navy-brick');
ok(navy && navy.ca.ok && near(navy.ca.primary.ratio, 11.48) && navy.ca.lowGraphics.includes('#E8B84B'), '默认套 report-navy-brick 达标；金黄 #E8B84B 标为数据色偏浅', navy ? `${navy.ca.primary.ratio} low=${navy.ca.lowGraphics.join(',')}` : '');
const ibm = audits.find(({ p }) => p.id === 'ibm-colorblind');
const tab = audits.find(({ p }) => p.id === 'tableau10');
ok(ibm && ibm.ca.primary.pass && ibm.ca.primary.ratio < 4.6 && tab && tab.ca.primary.pass && tab.ca.primary.ratio < 4.6, '边界套通过：ibm-colorblind / tableau10 恰过 4.5', `${ibm?.ca.primary.ratio} / ${tab?.ca.primary.ratio}`);
ok(audits.every(({ p, ca }) => ca.primary.ratio === contrast(p.primary, p.bg || '#FFFFFF')), 'auditPalette 与 contrast(primary,bg) 数值一致');

/* ------------------------------ 3) 自定义配色 / 深底 ------------------------------ */
const lightFail = contrastAudit({ palette: ['#FFBE98', '#F3D8CA'], primary: '#FFBE98', bg: '#FFFFFF' });
ok(!lightFail.ok && lightFail.failures.join(',') === 'primary' && near(lightFail.primary.ratio, 1.61) && lightFail.primary.ratio < 2, '亮色主色 #FFBE98 在白底判不合格（1.61:1）', String(lightFail.primary.ratio));
const darkBg = contrastAudit({ palette: ['#F0EEE9', '#C3CAD2'], primary: '#F0EEE9', bg: '#1B2A33' });
ok(darkBg.darkBg && darkBg.footnote.color === FOOTNOTE_COLORS.dark && darkBg.ok, '深底画布：脚注自动取 #C3CAD2 且达标', `fn=${darkBg.footnote.ratio}`);
const darkFail = contrastAudit({ palette: ['#2B2A26', '#4A4E69'], primary: '#2B2A26', bg: '#16242C' });
ok(!darkFail.ok && !darkFail.primary.pass && darkFail.footnote.pass, '深底 + 深色主色 → 主色不达标、脚注仍达标');
const noPrimary = contrastAudit({ palette: ['#1F3A5F', '#C8553D'], bg: '#FFFFFF' });
ok(noPrimary.primary.color === '#1F3A5F' && noPrimary.ok, '未给 primary 时取 palette[0]');
const emptyAudit = contrastAudit({});
ok(emptyAudit.primary.color === '#000000' && emptyAudit.ok && emptyAudit.graphics.length === 0, '空输入不崩（默认黑字白底）');

/* ------------------------------ 4) makeCase 告警联动 ------------------------------ */
const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
const c0 = cases[0];
const base = await makeCase(c0, {});
ok(base.validation.ok && !(base.warnings || []).some((w) => w.code === 'contrast-low') && base.contrast?.ok === true, '默认配色 makeCase：0 contrast-low 告警且 contrast.ok=true', `primary=${base.contrast?.primary.ratio}`);
const badStyle = styleFromColors('#FFBE98,#F3D8CA', { primary: '#FFBE98', bg: '#FFFFFF', name: '浅色测试' });
const badRes = await makeCase(c0, { style: badStyle });
const w = (badRes.warnings || []).find((x) => x.code === 'contrast-low');
ok(badRes.validation.ok && !!w && /主色 #FFBE98\/底 #FFFFFF = \d+(\.\d+)?:1/.test(w.msg), '浅色自定义配色：渲染/校验仍通过，但出 contrast-low 告警', w?.msg?.slice(0, 60));
// #3 回归：--require-footnote 不得误杀 contrast-low（脚注齐全时 validation.ok 必须为 true）
const antvReq = await makeCase(c0, { paletteId: 'antv', requireFootnote: true });
ok(antvReq.validation.ok && antvReq.footAudit.okForDelivery && (antvReq.warnings || []).some((x) => x.code === 'contrast-low'), '--require-footnote + antv 低对比度：脚注齐全时不误报 footnote-required', JSON.stringify(antvReq.validation.issues));

/* ------------------------------ 5) out/palettes.html 产物 ------------------------------ */
ok(existsSync(htmlFile), 'out/palettes.html 已生成（node scripts/build-palettes-page.mjs）');
if (existsSync(htmlFile)) {
  const html = readFileSync(htmlFile, 'utf8');
  const cards = html.match(/<section class="pal"[\s\S]*?<\/section>/g) || [];
  ok(cards.length === 13, 'palettes.html 13 张配色卡', String(cards.length));
  ok(cards.every((c) => /class="ctbox"/.test(c) && /主色 \/ 底色/.test(c) && /脚注 \/ 底色/.test(c) && /数据色最低/.test(c)), '每张卡都有 主色/脚注/数据色最低 三项读数');
  ok(list.every((p) => html.includes(`<code class="pid">${p.id}</code>`)), '13 个配色 id 全在页面上');
  const badCards = cards.filter((c) => c.includes('data-contrast="bad"'));
  ok(badCards.length === 1 && badCards[0].includes('<code class="pid">antv</code>') && badCards[0].includes('cflag bad') && badCards[0].includes('3.67:1'), '不合格卡片（antv）标红并显示 3.67:1 读数', `bad=${badCards.length}`);
  const okCards = cards.filter((c) => c.includes('data-contrast="ok"'));
  ok(okCards.length === 12 && okCards.every((c) => c.includes('cflag ok') || c.includes('cflag warn')), '其余 12 张为达标/达标但数据色偏浅', String(okCards.length));
  ok(html.includes('12 / 13') && html.includes('只看不达标') && html.includes('id="onlybad"') && html.includes('data-contrast="bad"') && html.includes('data-contrast="ok"') && html.includes('data-warn="1"'), '页头 12/13 达标 + 只看不达标筛选');
  ok(cards.some((c) => c.includes('data-gfxwarn="1"')) && cards.filter((c) => c.includes('cflag warn')).length >= 5, '数据色偏浅卡片带 cflag warn 标记');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
  let syn = true;
  try {
    new Function(script);
  } catch {
    syn = false;
  }
  ok(script.length > 150 && syn && script.includes('onlybad.checked') && script.includes("dataset.contrast === 'bad'") && script.includes('apply()'), '内联筛选脚本语法可解析');
  ok(!/>undefined</.test(html) && !/>NaN</.test(html) && !/>null</.test(html), '页面无 undefined / NaN / null 字样');
}

/* ------------------------------ 6) CLI 读数 ------------------------------ */
const cliShow = spawnSync(process.execPath, [join(root, 'scripts/palette.mjs'), 'show', 'antv'], { encoding: 'utf8' });
let showJson = null;
try {
  showJson = JSON.parse(cliShow.stdout);
} catch {}
ok(cliShow.status === 0 && showJson?._contrast?.ok === false && showJson._contrast.primary.ratio === 3.67, 'palette.mjs show antv：JSON 带 _contrast 读数且判不达标', cliShow.status === 0 ? `ratio=${showJson?._contrast?.primary?.ratio}` : 'exit=' + cliShow.status);
const cliList = spawnSync(process.execPath, [join(root, 'scripts/palette.mjs'), 'list'], { encoding: 'utf8' });
ok(cliList.status === 0 && /antv\s+engine\s+#1783FF \(3\.67 !\)/.test(cliList.stdout) && /report-navy-brick\s+report\s+#1F3A5F \(11\.48\)/.test(cliList.stdout), 'palette.mjs list：主色后带对比度、不达标标 !');

console.log(fails ? `\n${fails} 项未通过` : '\n对比度校验验收全部通过');
if (fails) process.exitCode = 1;
