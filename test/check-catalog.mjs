// 模板目录检索页验收（P2-5）：
//  1) 中文关键词 / 搜索索引 / 意图→家族 与选型层一致
//  2) filterCatalog 过滤语义：家族 / 关键词 AND / 仅数值 / 隐藏弃用 / 方向 / 大小写
//  3) buildCatalogHtml：276 行静态表、7 张家族卡、参考用例链接、脚本语法、转义
//  4) 真实构建产物 out/catalog.html 与 catalog.json 同步
// 用法：node test/check-catalog.mjs
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  FAMILY_META,
  FAMILY_ORDER,
  FAMILY_INTENTS,
  INTENT_ZH,
  STRUCTURE_HINTS,
  keywordsOf,
  zhTagsOf,
  searchTextOf,
  filterCatalog,
  buildCatalogHtml,
} from '../lib/catalog-page.mjs';
import { FAMILY_OF_INTENT } from '../lib/select.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(join(root, 'lib/catalog.json'), 'utf8'));
const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
const templates = catalog.templates;
const htmlFile = join(root, 'out/catalog.html');

let fails = 0;
const ok = (cond, label, extra = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`);
};
const byId = (id) => templates.find((t) => t.id === id);

/* ------------------------------ 1) 关键词与意图映射 ------------------------------ */
ok(Object.keys(FAMILY_META).length === 7 && FAMILY_ORDER.every((f) => FAMILY_META[f]?.zh && FAMILY_META[f]?.color && FAMILY_META[f]?.use), '7 个家族都有中文名 / 颜色 / 用途');
ok(templates.every((t) => FAMILY_META[t.family]), 'catalog 里每个模板的 family 都在 FAMILY_META');

// FAMILY_INTENTS 与 select.mjs 的 FAMILY_OF_INTENT 必须一致（避免页面说明与选型漂移）
const intentKeys = Object.keys(FAMILY_OF_INTENT).sort();
const fromPage = Object.entries(FAMILY_INTENTS).flatMap(([f, ints]) => ints.map((i) => [i, f]));
const pageMap = Object.fromEntries(fromPage);
ok(intentKeys.length === 13 && fromPage.length === 13 && intentKeys.every((k) => pageMap[k] === FAMILY_OF_INTENT[k]), 'FAMILY_INTENTS 与 select.FAMILY_OF_INTENT 完全一致（13 个意图）', `select=${intentKeys.length} page=${fromPage.length}`);
ok(intentKeys.every((k) => INTENT_ZH[k]), '每个意图都有中文名');

const funnelT = templates.find((t) => /^sequence-funnel/.test(t.id) && !t.deprecated);
ok(!!funnelT && zhTagsOf(funnelT).includes('漏斗'), 'sequence-funnel-* 命中中文词「漏斗」', funnelT?.id);
const pieT = templates.find((t) => t.structure === 'chart-pie');
ok(!!pieT && zhTagsOf(pieT).includes('饼图'), 'chart-pie 命中「饼图」', pieT?.id);
const tlT = templates.find((t) => t.structure === 'sequence-timeline');
ok(!!tlT && zhTagsOf(tlT).includes('时间线'), 'sequence-timeline 命中「时间线」', tlT?.id);
const quadT = templates.find((t) => t.family === 'compare' && t.structure === 'quadrant' && !t.deprecated);
ok(!!quadT && zhTagsOf(quadT).includes('四象限'), 'compare-quadrant-* 命中「四象限」', quadT?.id);
const cmpT = templates.find((t) => t.structure === 'compare-binary-horizontal' && !t.deprecated);
ok(!!cmpT && zhTagsOf(cmpT).includes('对比') && zhTagsOf(cmpT).includes('VS'), 'compare-binary-* 命中「对比」「VS」', cmpT?.id);

ok(templates.every((t) => keywordsOf(t).includes(t.familyZh) && keywordsOf(t).includes(t.family)), '每个模板关键词都含 familyZh + family');
ok(templates.filter((t) => t.supportsValue).every((t) => keywordsOf(t).includes('数值')), 'supportsValue 模板关键词含「数值」');
ok(templates.filter((t) => t.orient === 'lr').every((t) => keywordsOf(t).includes('横向')), 'orient=lr 模板关键词含「横向」');
ok(templates.filter((t) => t.orient === 'tb').every((t) => keywordsOf(t).includes('纵向')), 'orient=tb 模板关键词含「纵向」');
ok(templates.filter((t) => t.deprecated).every((t) => keywordsOf(t).includes('弃用')), 'deprecated 模板关键词含「弃用」');
const kw0 = searchTextOf(templates[0]);
ok(kw0 === kw0.toLowerCase() && kw0.includes(templates[0].id.toLowerCase()) && kw0.includes(templates[0].structure.toLowerCase()), 'searchTextOf 小写且含 id / structure');
ok(STRUCTURE_HINTS.length >= 20, '中文结构提示规则 ≥ 20 条', String(STRUCTURE_HINTS.length));

/* ------------------------------ 2) filterCatalog ------------------------------ */
const depCount = templates.filter((t) => t.deprecated).length;
const valCount = templates.filter((t) => t.supportsValue && !t.deprecated).length;
ok(filterCatalog(templates).length === 276 - depCount, `默认隐藏弃用（${276 - depCount} / 276）`, String(filterCatalog(templates).length));
ok(filterCatalog(templates, { hideDeprecated: false }).length === 276, 'hideDeprecated:false 显示全部 276');
ok(filterCatalog(templates, { family: 'quadrant' }).length === 0, 'quadrant 家族默认 0 条（3 个全弃用）');
const qCompare = filterCatalog(templates, { family: 'compare', q: 'quadrant' });
ok(qCompare.length > 0 && qCompare.every((t) => t.structure === 'quadrant'), 'compare 家族 + 搜 quadrant → 全为 compare-quadrant-*', `${qCompare.length} 条`);
const qFunnel = filterCatalog(templates, { q: '漏斗' });
ok(qFunnel.length > 0 && qFunnel.every((t) => /funnel/.test(t.id + ' ' + t.structure)), '搜「漏斗」→ 全是 funnel 模板', `${qFunnel.length} 条`);
ok(qFunnel.some((t) => t.id === funnelT.id), '搜「漏斗」包含 ' + funnelT.id);
const qPie = filterCatalog(templates, { q: '饼图' });
ok(qPie.length > 0 && qPie.every((t) => t.structure === 'chart-pie'), '搜「饼图」→ 全为 chart-pie', `${qPie.length} 条`);
const qTl = filterCatalog(templates, { q: '时间线' });
ok(qTl.length > 0 && qTl.every((t) => /timeline/.test(t.id + ' ' + t.structure)), '搜「时间线」→ 全是 timeline 模板', `${qTl.length} 条`);
const qAnd = filterCatalog(templates, { q: 'funnel 顺序' });
ok(qAnd.length > 0 && qAnd.length <= filterCatalog(templates, { q: 'funnel' }).length && qAnd.every((t) => searchTextOf(t).includes('funnel') && searchTextOf(t).includes('顺序')), '多词空格 = AND（funnel 顺序）', `${qAnd.length} 条`);
ok(filterCatalog(templates, { q: 'FUNNEL' }).length === filterCatalog(templates, { q: 'funnel' }).length, '搜索大小写不敏感');
ok(filterCatalog(templates, { q: '   ' }).length === 276 - depCount, '空白搜索 = 不过滤');
ok(filterCatalog(templates, { q: '绝对不存在的关键词zzz' }).length === 0, '无匹配返回 0');
ok(filterCatalog(templates, { onlyValue: true }).length === valCount && filterCatalog(templates, { onlyValue: true }).every((t) => t.supportsValue && !t.deprecated), '仅支持数值 → 计数与标记一致', `${valCount} 条`);
const oriLr = filterCatalog(templates, { orient: 'lr' });
ok(oriLr.length > 0 && oriLr.every((t) => t.orient === 'lr'), '方向 lr 过滤', `${oriLr.length} 条`);
const qFunnelVal = filterCatalog(templates, { q: '漏斗', onlyValue: true });
ok(qFunnelVal.length < qFunnel.length, '筛选可叠加（漏斗 + 仅数值更少）', `${qFunnelVal.length} ≤ ${qFunnel.length}`);

/* ------------------------------ 3) buildCatalogHtml ------------------------------ */
const existsSet = new Set(['A', 'AA']);
const html = buildCatalogHtml({
  catalog,
  cases,
  existingCases: existsSet,
  nav: [{ href: 'palettes.html', label: '配色库' }],
});
ok((html.match(/<tr data-fam="/g) || []).length === 276, 'HTML 静态渲染 276 行', String((html.match(/<tr data-fam="/g) || []).length));
ok(templates.every((t) => html.includes(`data-id="${t.id}"`)), '276 个模板 ID 全部出现在静态表');
ok((html.match(/class="fcard"/g) || []).length === 7, '7 张家族卡');
ok(FAMILY_ORDER.every((f) => html.includes(`data-fam="${f}"`)), '7 个家族 data-fam 都在');
ok(/quadrant[\s\S]{0,400}3 个已弃用/.test(html), 'quadrant 家族卡标注 3 个已弃用');
ok(html.includes('id="q"') && html.includes('id="cnt"') && html.includes('id="onlyVal"') && html.includes('id="hideDep"') && html.includes('id="ori"') && html.includes('id="empty"') && html.includes('id="clear"'), '交互控件 id 齐全');
ok((html.match(/data-kw="/g) || []).length === 276, '每行都带 data-kw 搜索索引');
ok(html.includes('class="hint">漏斗<'), '行内中文关键词 chips 出现「漏斗」');
const caseA = cases.find((c) => c.id === 'A');
const caseAA = cases.find((c) => c.id === 'AA');
ok(html.includes(`data-id="${caseA.expect.chosen}"`) && html.includes('href="case-A.html"'), '用例 A 挂到其 expect.chosen 模板行', caseA.expect.chosen);
ok(html.includes('href="case-AA.html"'), '用例 AA 挂到其模板行', caseAA.expect.chosen);
ok(!html.includes('href="case-B.html"'), '不在 existingCases 的用例不生成链接');
ok(html.includes('<nav>') && html.includes('href="palettes.html"'), '顶部导航按传入渲染');
const noNav = buildCatalogHtml({ catalog, cases: [], existingCases: null });
ok(!noNav.includes('<nav>'), '不传 nav 不出导航块');
ok(!noNav.includes('href="case-A.html"'), 'cases 为空时不生成参考用例链接');

// 提取 <script> 语法检查
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
let syntaxOk = true;
let syntaxErr = '';
try {
  new Function(script);
} catch (e) {
  syntaxOk = false;
  syntaxErr = e.message;
}
ok(script.length > 200 && syntaxOk, '内联脚本语法可解析', syntaxErr);
ok(script.includes('dataset') && script.includes("indexOf(kws") && script.includes('apply()'), '内联脚本含筛选逻辑与首屏 apply');

// 转义：恶意模板字段不能原样注入
const evil = {
  ...templates[0],
  id: 'evil-<img src=x onerror=alert(1)>',
  itemTypes: ['<script>alert(1)</script>'],
  structure: 'evil"<b>',
};
const evilHtml = buildCatalogHtml({ catalog: { ...catalog, templates: [evil], total: 1 }, cases: [], existingCases: null });
ok(!evilHtml.includes('<img src=x onerror=alert(1)>') && !evilHtml.includes('<script>alert(1)</script>') && evilHtml.includes('&lt;img src=x onerror=alert(1)&gt;'), '模板字段 HTML 转义（id / itemTypes）');
ok(!/>undefined</.test(html) && !/>NaN</.test(html) && !/>null</.test(html), '页面无 undefined / NaN / null 字样');

/* ------------------------------ 4) 真实产物同步 ------------------------------ */
ok(existsSync(htmlFile), 'out/catalog.html 已生成（npm run build-catalog）');
if (existsSync(htmlFile)) {
  const real = readFileSync(htmlFile, 'utf8');
  ok((real.match(/<tr data-fam="/g) || []).length === 276, 'out/catalog.html 静态表 276 行');
  ok(templates.every((t) => real.includes(`data-id="${t.id}"`)), 'out/catalog.html 与 lib/catalog.json 的 276 个 ID 完全同步');
  ok(real.includes('data-kw="') && real.includes('漏斗') && real.includes('饼图') && real.includes('时间线'), 'out/catalog.html 中文关键词可用');
  ok(real.includes('href="case-A.html"') && real.includes('href="palettes.html"') && real.includes('href="cases.html"'), 'out/catalog.html 带参考用例与页间导航');
  const liveScript = real.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
  let liveOk = true;
  try {
    new Function(liveScript);
  } catch {
    liveOk = false;
  }
  ok(liveScript.length > 200 && liveOk, 'out/catalog.html 内联脚本语法可解析');
}

console.log(fails ? `\n${fails} 项未通过` : '\n目录检索页验收全部通过');
if (fails) process.exitCode = 1;
