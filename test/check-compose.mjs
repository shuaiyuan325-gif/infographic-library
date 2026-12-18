// 多图编排验收（P2-1）：
//  1) 150 字级汇报稿 + 2 个数据集 → 抽 claim / evidence / caveat → 1 主图 + 1 辅图 + 讲稿—图元素对应表
//  2) 结构化数据集（sides/items）自动转 DSL；也支持直接给原 DSL 块
//  3) 单数据集只出 1 张主图；超 maxCharts 的进 dropped 并告警
//  4) 缺脚注 → footnote-gap 告警；--require-footnote 时校验不通过（footnote-required）
// 用法：node test/check-compose.mjs
import { readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { planBrief, parseDslData, datasetToDsl, inferIntent, splitSentences } from '../lib/compose.mjs';
import { composeBrief } from '../scripts/compose.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmpBase = join(root, 'out', '_compose-check');
rmSync(tmpBase, { recursive: true, force: true });
mkdirSync(tmpBase, { recursive: true });

const brief = JSON.parse(readFileSync(join(root, 'test/brief-example.json'), 'utf8'));
const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));

let fails = 0;
const ok = (cond, label, extra = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`); };

// ───────── 1) 纯规划：抽取 + 匹配 + 角色 + 对应表 ─────────
const plan = planBrief(brief);
ok(splitSentences(brief.text).length === 5 && plan.sentenceCount === 5, '150 字级汇报稿拆成 5 句', `正文字符 ${[...brief.text].length}`);
ok(plan.charts.length === 2 && plan.charts.filter((c) => c.role === 'main').length === 1 && plan.charts.filter((c) => c.role === 'support').length === 1, '判定为 1 主图 + 1 辅图', plan.charts.map((c) => `${c.role}:${c.chartId}(${c.intent})`).join(' / '));
ok(plan.meta.layout === '1 主图 + 1 辅图', 'meta.layout 说明编排形态', plan.meta.layout);
ok(plan.claim?.index === 0 && /整体好于预期/.test(plan.claim.text), '首句识别为结论（claim）', plan.claim?.text.slice(0, 18));
const ev = plan.correspondence.filter((r) => r.role === 'evidence');
const cav = plan.correspondence.filter((r) => r.role === 'caveat');
ok(ev.length >= 2 && cav.length === 1, '句子角色：证据/口径已分开', `evidence=${ev.length} caveat=${cav.length}`);
ok(plan.correspondence.length === plan.sentenceCount && plan.correspondence.every((r) => r.text && r.role), '对应表逐句覆盖（无漏句）', `rows=${plan.correspondence.length}`);
const rowLicense = plan.correspondence.find((r) => r.chartId === 'license' && r.role === 'evidence');
const rowFunnel = plan.correspondence.find((r) => r.chartId === 'funnel' && r.role === 'evidence' && /120/.test(r.text));
ok(!!rowLicense && /基础资金/.test(rowLicense.element) && /1200万/.test(rowLicense.element) && /900万/.test(rowLicense.element), '证据句→图上元素（license：基础资金 1200万 / 900万）', rowLicense?.element);
ok(!!rowFunnel && /初步接触/.test(rowFunnel.element) && /120/.test(rowFunnel.element), '证据句→图上元素（funnel：初步接触 120）', rowFunnel?.element);
ok(plan.caveats.length === 1 && plan.caveats[0].mergedInto.length === 1 && plan.caveats[0].mergedInto[0] === 'license', '口径句按关键词归属 license 并自动并入其脚注 note', JSON.stringify(plan.caveats[0].mergedInto));
ok(plan.charts.find((c) => c.chartId === 'license').caveatMerged === true && plan.charts.find((c) => c.chartId === 'license').footnote?.note?.includes('逐条读数') && plan.charts.find((c) => c.chartId === 'funnel').caveatMerged === false && !plan.charts.find((c) => c.chartId === 'funnel').footnote?.note, '只有归属图的脚注写入 note（funnel 脚注不被塞入口径句）');
ok(plan.warnings.length === 0, '无编排告警', plan.warnings.map((w) => w.code).join(',') || '0');
const funnelPlan = plan.charts.find((c) => c.chartId === 'funnel');
const licensePlan = plan.charts.find((c) => c.chartId === 'license');
ok(funnelPlan.intent === 'conversion' && funnelPlan.shape.n === 5 && funnelPlan.shape.mustShowValue && funnelPlan.shape.values.length === 5, 'funnel 形态：conversion / 5 项 / 带数值', JSON.stringify(funnelPlan.shape));
ok(licensePlan.intent === 'compare' && licensePlan.shape.twoSides === true && licensePlan.shape.values.length === 8 && licensePlan.shape.values.includes('1200万') && licensePlan.shape.values.includes('全渠道'), 'license 形态：compare / 双侧 / 8 个数值槽（含文本值）', JSON.stringify(licensePlan.shape));

// 数据集 → DSL（结构化字段自动拼）与解析回读
const dslCompare = datasetToDsl(brief.datasets[0]);
const factsCompare = parseDslData(dslCompare);
ok(dslCompare.startsWith('data\n') && factsCompare.topItems.length === 2 && factsCompare.labels.includes('基础资金') && factsCompare.values.includes('1200万'), '结构化 sides 自动生成 DSL 并可回读（2 个根 + 标签/数值）');
ok(inferIntent({ kind: 'tree' }) === 'hierarchy' && inferIntent({ kind: 'relation' }) === 'relation', '无 intent 时按 kind 推断（tree→hierarchy / relation→relation）');
const treeDsl = datasetToDsl({ kind: 'tree', title: 'T', root: { label: '根', children: [{ label: '子', value: '1' }] } });
const relDsl = datasetToDsl({ kind: 'relation', title: 'R', nodes: [{ id: 'a', label: '甲' }, { id: 'b', label: '乙' }], relations: [{ from: 'a', to: 'b', label: '合作' }] });
ok(parseDslData(treeDsl).rootNode?.fields.label === '根' && parseDslData(relDsl).values.length === 0 && parseDslData(relDsl).relations.some((l) => /甲|a/.test(l) && /->/.test(l)), 'tree / relation 数据结构可生成 DSL（根节点与关系行）');

// ───────── 2) 真正编排：出 2 张图 + 报告页 + 对应表文件 ─────────
const res = await composeBrief(brief, { outBase: tmpBase });
const dir = res.dir;
const cF = res.plan.charts.find((c) => c.chartId === 'funnel');
const cL = res.plan.charts.find((c) => c.chartId === 'license');
ok(res.plan.charts.length === 2 && res.plan.charts.every((c) => c.validation?.ok), '2 张图全部渲染且校验通过', res.plan.charts.map((c) => `${c.chartId}→${c.templateId}`).join(' / '));
ok(cF.family === 'sequence' && cF.templateId && cL.family === 'compare' && cL.templateId, '每张图自动选到对应家族的模板', `funnel=${cF.templateId}（${cF.family}）; license=${cL.templateId}（${cL.family}）`);
ok(res.plan.charts.every((c) => c.warnings.length === 0 && c.icons.misses.length === 0), '脚注齐全无告警、图标 0 占位', `icons=${res.plan.charts.map((c) => c.icons.used.length).join('+')}`);
ok(['index.html', 'correspondence.md', 'plan.json', 'case-funnel.svg', 'case-funnel.html', 'case-license.svg', 'case-license.html'].every((f) => existsSync(join(dir, f))), '产物文件齐全（页面/对应表/计划/两图 SVG+HTML）');
const page = readFileSync(join(dir, 'index.html'), 'utf8');
ok(/讲稿—图元素对应表/.test(page) && /case-license\.svg/.test(page) && /case-funnel\.png|case-funnel\.svg/.test(page), '报告页含图卡与「讲稿—图元素对应表」', `page=${Math.round(page.length / 1024)}KB`);
ok(/已并入/.test(page) && /口径提示/.test(page) && /基础资金/.test(page), '报告页展示口径合并与图上元素');
ok(!/undefined|\[object Object\]/.test(page), '报告页无 undefined / [object Object] 残留');
const md = readFileSync(join(dir, 'correspondence.md'), 'utf8');
ok(/\| # \| 讲稿原句 \| 角色 \| 对应图 \| 图上元素 \|/.test(md) && /基础资金/.test(md) && /已并入/.test(md), 'correspondence.md 表格可读（5 句 + 口径合并）');
const planBack = JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8'));
ok(planBack.charts.length === 2 && planBack.correspondence.length === 5 && planBack.outputs?.page === res.files.page, 'plan.json 落盘完整（图表、对应表、产物路径）');

// ───────── 3) 单数据集 → 只出 1 张主图 ─────────
const singleBrief = {
  ...brief,
  id: 'single-case',
  title: '只看合作条件',
  text: '2026 年某方案联合推广项目整体好于预期，核心看合作条件。合作条件上，方案 A 基础资金 1200 万、收益比例 8%，方案 B 基础资金 900 万、收益比例 11%。双方口径不同，只逐条读数、不做加减。',
  datasets: [brief.datasets[0]],
};
const singlePlan = planBrief(singleBrief);
ok(singlePlan.charts.length === 1 && singlePlan.charts[0].role === 'main' && singlePlan.meta.layout === '单图足够', '单一数据集判定「单图足够」（1 张主图）', `charts=${singlePlan.charts.length} layout=${singlePlan.meta.layout}`);
ok(singlePlan.correspondence.filter((r) => r.role === 'evidence').every((r) => r.chartId === 'license'), '单图时证据句全部落到该图');
const singleRes = await composeBrief(singleBrief, { outBase: tmpBase });
ok(singleRes.plan.charts.length === 1 && singleRes.plan.charts[0].validation.ok && singleRes.plan.warnings.length === 0, '单图编排渲染通过、0 告警', singleRes.plan.charts[0].templateId);

// ───────── 4) 缺脚注 → 告警；--require-footnote → 校验不通过 ─────────
const noFoot = { ...singleBrief, id: 'no-foot' };
delete noFoot.footnote;
const noFootPlan = planBrief(noFoot);
ok(noFootPlan.charts[0].footnote === null && noFootPlan.charts[0].caveatMerged === false, 'brief/dataset 都没脚注时图脚注为空（口径句不硬塞）', JSON.stringify(noFootPlan.correspondence.find((r) => r.role === 'caveat')?.element));
const warnRes = await composeBrief(noFoot, { outBase: tmpBase });
ok(warnRes.plan.charts[0].validation.ok && warnRes.plan.warnings.some((w) => w.code === 'footnote-gap' && /数据集|brief/.test(w.msg) === false), '缺脚注默认只告警（footnote-gap）不拦截', warnRes.plan.warnings.map((w) => w.code).join(','));
const reqRes = await composeBrief(noFoot, { outBase: tmpBase, requireFootnote: true });
ok(reqRes.plan.charts[0].validation.ok === false && reqRes.plan.charts[0].validation.issues.some((i) => i.code === 'footnote-required'), '--require-footnote 时缺脚注 → 校验不通过 footnote-required', reqRes.plan.charts[0].validation.issues.map((i) => i.code).join(','));

// ───────── 5) 直接给原 DSL 块 + 超 maxCharts 裁剪 ─────────
const H = cases.find((c) => c.id === 'H');
const rawBrief = {
  id: 'raw-dsl',
  title: '复购率要点',
  text: '四条产品线的客户复购率中，童装 62% 最高，玩具 48%。',
  footnote: H.footnote,
  datasets: [{ id: 'repurchase', intent: 'list', keywords: ['复购率', '童装', '玩具'], dsl: H.data }],
};
const rawPlan = planBrief(rawBrief);
ok(rawPlan.charts.length === 1 && rawPlan.charts[0].intent === 'list' && rawPlan.charts[0].shape.values.includes('62%'), '直接给现成 DSL 块也能识别标签/数值', JSON.stringify(rawPlan.charts[0].shape));
const rawRes = await composeBrief(rawBrief, { outBase: tmpBase });
ok(rawRes.plan.charts[0].validation.ok && rawRes.plan.warnings.length === 0, '原始 DSL 块直接编排渲染通过', rawRes.plan.charts[0].templateId);

const capBrief = {
  ...brief,
  id: 'cap-case',
  text: `${brief.text}另外其他要点 5。`,
  datasets: [...brief.datasets, { id: 'extra', title: '其他要点', intent: 'list', keywords: ['其他要点'], items: [{ label: '其他要点', value: '5' }] }],
};
const capPlan = planBrief(capBrief, { maxCharts: 2 });
ok(capPlan.charts.length === 2 && capPlan.dropped.length === 1 && /maxCharts=2/.test(capPlan.dropped[0].reason) && capPlan.warnings.some((w) => w.code === 'charts-capped'), '超过 maxCharts 的图进 dropped 并告警 charts-capped', `dropped=${capPlan.dropped.map((d) => d.chartId).join(',')}`);

// ───────── 6) #8 + #16 回归：含数字口径句 / 缺 ds.id 不泄漏 / Q3 不误配 "3" ─────────
const cavNumPlan = planBrief({
  id: 'cav-num',
  text: '整体表现稳健。方案 A 基础资金 1200 万。口径提示：方案 A 基础资金按 2026 年含税口径统计，不含返点。',
  footnote: { source: '内部表', period: '2026' },
  datasets: [
    { title: '方案对照', keywords: ['方案 A', '基础资金'], kind: 'list', items: [{ label: '基础资金', value: '1200万' }] },
    { title: '线索转化', keywords: ['线索'], kind: 'sequence', items: [{ label: '签约', value: '3' }] },
  ],
});
ok(cavNumPlan.caveats.length === 1 && cavNumPlan.caveats[0].mergedInto.join(',') === 'd1', '#8：含年份数字的口径句仍判 caveat，且缺 ds.id 时按 chartId 归属不泄漏到 d2', JSON.stringify(cavNumPlan.caveats));
const q3Plan = planBrief({
  id: 'q3-test',
  text: '整体看 Q3 表现平稳。',
  footnote: { source: '内部表', period: '2026Q3' },
  datasets: [{ id: 's', title: '线索', kind: 'sequence', items: [{ label: '签约', value: '3' }] }],
});
ok(q3Plan.warnings.some((w) => w.code === 'evidence-unmapped'), '#16：Q3 不再误匹配短数字 "3"', JSON.stringify(q3Plan.warnings));

rmSync(tmpBase, { recursive: true, force: true });
console.log(fails ? `\n${fails} 项未通过` : '\n编排层验收全部通过');
if (fails) process.exitCode = 1;
