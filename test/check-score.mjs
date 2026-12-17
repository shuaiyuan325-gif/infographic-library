// 黄金评测集跑分验收（P3-2）：
//  1) evaluateRow：Top1 / Top3 / 渲染（选型类 issue 不算渲染失败）/ 脚注完整 单条判定
//  2) scoreRows：混合结果的四项指标、未命中清单、失败指标、自定义目标线、空集/未锁黄金
//  3) formatScore：摘要文本（四项 + 计数 + 总判定 + 未命中清单）
//  4) 黄金集完整性：test/cases.json 30 条 / 13 意图 / 唯一 id / 每条都有 expect.family + expect.chosen 且模板存在
//  5) 真实回归结果：out/cases-result.json + out/score.json + out/score.txt 同步，30/30 四项全达标
//  6) CLI：scripts/score.mjs 正/负向（改坏一条 Top1 → 退出码 1 + misses.top1）；--run 重算
// 用法：node test/check-score.mjs（需先跑 npm test 生成 out/cases-result.json）
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  GOLD_TARGETS,
  METRIC_LABELS,
  evaluateRow,
  scoreRows,
  formatScore,
  toResultRow,
  SELECTION_ISSUE_CODES,
} from '../lib/score.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'out');
const tmpDir = join(outDir, '_score-check');

let fails = 0;
const ok = (cond, label, extra = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`);
};

/* ------------------------------ 1) 单条判定 ------------------------------ */
const mkRow = (over = {}) => ({
  id: 'T',
  name: '测试',
  intent: 'compare',
  family: 'compare',
  chosen: 'tpl-a',
  expect: { family: 'compare', chosen: 'tpl-a' },
  alternatives: ['tpl-b', 'tpl-c'],
  footnoteLines: 3,
  footnoteAudit: { hasFootnote: true, fields: ['source', 'period'], missing: [], okForDelivery: true },
  issues: [],
  warnings: [],
  ok: true,
  ...over,
});

const e1 = evaluateRow(mkRow());
ok(e1.top1 && e1.top3Hit && e1.rank === 1 && e1.renderOk && e1.footnoteOk && e1.familyHit, '完美行：Top1/Top3/render/footnote/family 全中', JSON.stringify(e1));

const e2 = evaluateRow(mkRow({ chosen: 'tpl-b', alternatives: ['tpl-a', 'tpl-c'] }));
ok(!e2.top1 && e2.top3Hit && e2.rank === 2 && e2.renderOk, '漂移到备选 #1：Top1 丢、Top3 仍中（rank=2）', `rank=${e2.rank}`);

const e3 = evaluateRow(mkRow({ chosen: 'tpl-z', alternatives: ['tpl-b', 'tpl-c'] }));
ok(!e3.top1 && !e3.top3Hit && e3.rank === 0, '黄金模板不在 Top3：Top1/Top3 双丢', `rank=${e3.rank}`);

const e4 = evaluateRow(mkRow({ chosen: 'tpl-b', alternatives: ['tpl-a', 'tpl-c'], issues: [{ code: 'selection-drift', msg: 'x' }] }));
ok(!e4.top1 && e4.top3Hit && e4.renderOk, '仅 selection-drift：不算渲染失败（由 Top1 反映）', JSON.stringify({ renderOk: e4.renderOk, codes: e4.issues }));

const e5 = evaluateRow(mkRow({ issues: [{ code: 'svg-nan' }, { code: 'missing-text' }] }));
ok(!e5.renderOk && e5.top1 && e5.issues.length === 2, '有 svg-nan/missing-text：renderOk=false，其余指标不受累', JSON.stringify(e5.issues));

const e6 = evaluateRow(mkRow({ footnoteAudit: { okForDelivery: false, missing: ['period'] } }));
ok(!e6.footnoteOk && e6.top1 && e6.renderOk, '脚注缺 period：footnoteOk=false', JSON.stringify(e6.footnoteOk));

const e7 = evaluateRow(mkRow({ footnoteLines: 0 }));
ok(!e7.footnoteOk, '脚注 0 行（即使 okForDelivery 为真）：footnoteOk=false');

const e8 = evaluateRow(mkRow({ chosen: null, alternatives: [], error: 'boom' }));
ok(!e8.renderOk && !e8.top1 && !e8.top3Hit && e8.rank === 0, '异常行（无选中/无备选）：全不命中');

const e9 = evaluateRow(mkRow({ expect: { family: 'chart' }, family: 'compare' }));
ok(!e9.familyHit && !e9.top1 && !e9.top3Hit && e9.renderOk, '家族漂移：familyHit=false；无黄金模板时不计 Top1 分母', JSON.stringify({ familyHit: e9.familyHit, top1: e9.top1 }));

ok(SELECTION_ISSUE_CODES.includes('selection-drift') && SELECTION_ISSUE_CODES.includes('expect-family') && SELECTION_ISSUE_CODES.length === 2, '选型类 issue 白名单恰为 selection-drift / expect-family');

/* ------------------------------ 2) 混合结果整体指标 ------------------------------ */
const mixed = [
  mkRow({ id: 'M1' }), // top1 ✓ top3 ✓ render ✓ fn ✓
  mkRow({ id: 'M2', chosen: 'tpl-b', alternatives: ['tpl-a', 'tpl-c'] }), // top1 ✗ top3 ✓ render ✓ fn ✓
  mkRow({ id: 'M3', chosen: 'tpl-z', alternatives: ['tpl-x', 'tpl-y'], issues: [{ code: 'svg-nan' }] }), // top1 ✗ top3 ✗ render ✗ fn ✓
  mkRow({ id: 'M4', chosen: 'tpl-b', alternatives: ['tpl-a', 'tpl-c'], footnoteAudit: { okForDelivery: false }, footnoteLines: 0 }), // top1 ✗ top3 ✓ render ✓ fn ✗
];
const s = scoreRows(mixed);
ok(s.total === 4 && s.pass === false, '混合 4 条：total=4、未全达标 pass=false');
ok(s.metrics.top1.hits === 1 && s.metrics.top1.total === 4 && s.metrics.top1.rate === 0.25, 'Top1 = 1/4 = 0.25', JSON.stringify(s.metrics.top1));
ok(s.metrics.top3.hits === 3 && s.metrics.top3.rate === 0.75, 'Top3 = 3/4 = 0.75', JSON.stringify(s.metrics.top3));
ok(s.metrics.render.hits === 3 && s.metrics.render.rate === 0.75, '渲染 = 3/4 = 0.75', JSON.stringify(s.metrics.render));
ok(s.metrics.footnote.hits === 3 && s.metrics.footnote.rate === 0.75, '脚注 = 3/4 = 0.75', JSON.stringify(s.metrics.footnote));
ok(s.misses.top1.join(',') === 'M2,M3,M4' && s.misses.top3.join(',') === 'M3' && s.misses.render.join(',') === 'M3' && s.misses.footnote.join(',') === 'M4', '未命中清单按指标归类正确', JSON.stringify(s.misses));
ok(['top1', 'top3', 'render', 'footnote'].every((k) => s.failed.includes(k)), '未达标指标清单包含四项', s.failed.join(','));

const perfect = [mkRow({ id: 'P1' }), mkRow({ id: 'P2' })];
const sp = scoreRows(perfect);
ok(sp.pass === true && sp.failed.length === 0 && sp.metrics.top1.rate === 1 && sp.metrics.top3.rate === 1 && sp.metrics.render.rate === 1 && sp.metrics.footnote.rate === 1, '全部完美：pass=true、四项 100%');
ok(sp.metrics.top1.target === 1 && GOLD_TARGETS.top1 === 1 && GOLD_TARGETS.top3 === 1 && GOLD_TARGETS.render === 1 && GOLD_TARGETS.footnote === 1, '默认目标线四项均为 1.0（100%）');

const st = scoreRows(mixed, { top1: 0.25, top3: 0.75, render: 0.75, footnote: 0.75 });
ok(st.pass === true && st.failed.length === 0 && st.metrics.top1.target === 0.25, '自定义目标线 0.25/0.75：混合结果达标 pass=true', JSON.stringify(st.failed));

const stBad = scoreRows(mixed, { top1: 0.3, top3: 0.75, render: 0.75, footnote: 0.75 });
ok(stBad.pass === false && stBad.failed.join(',') === 'top1', '自定义目标线 top1=0.30：只有 top1 未达标', stBad.failed.join(','));

const se = scoreRows([]);
ok(se.total === 0 && !se.pass && se.metrics.top1.total === 0 && se.metrics.top1.rate === 0 && se.metrics.render.total === 0, '空结果集：不崩、pass=false、比例 0');

const su = scoreRows([mkRow({ id: 'U1', expect: { family: 'compare' } })]);
ok(su.metrics.top1.total === 0 && su.metrics.top3.total === 0 && su.unlocked.join(',') === 'U1' && su.metrics.render.hits === 1 && su.metrics.footnote.hits === 1, '未锁 expect.chosen：不进 Top1/Top3 分母，列入 unlocked', JSON.stringify({ unlocked: su.unlocked, top1: su.metrics.top1 }));

const sb = scoreRows(perfect.concat([mkRow({ id: 'B1', intent: 'chart', expect: { family: 'compare', chosen: 'tpl-x' }, chosen: 'tpl-a' })]));
ok(sb.byIntent.compare.cases === 2 && sb.byIntent.compare.top1 === 2 && sb.byIntent.chart.cases === 1 && sb.byIntent.chart.top1 === 0, '按意图分组统计 cases/top1/render/footnote', JSON.stringify(sb.byIntent));

/* ------------------------------ 3) 摘要文本 ------------------------------ */
const txt = formatScore(s);
ok(Object.values(METRIC_LABELS).every((l) => txt.includes(l)), '摘要含四个指标中文名');
ok(txt.includes('1 / 4') && txt.includes('25.0%') && txt.includes('未命中：') && txt.includes('M2、M3、M4'), '摘要含计数/百分比/未命中用例 id', txt.split('\n').slice(0, 6).join(' | '));
ok(txt.includes('总判定：FAIL') && txt.includes('未达标：'), '未达标时摘要写明 FAIL 与未达标指标');
const txtOk = formatScore(sp);
ok(txtOk.includes('2 条用例') && txtOk.includes('2 / 2') && txtOk.includes('100.0%') && txtOk.includes('总判定：PASS') && txtOk.includes('未命中：无'), '全达标摘要：PASS + 未命中无');
ok(formatScore(su).includes('未锁黄金模板'), '未锁黄金时摘要提示');

/* ------------------------------ 4) 黄金集完整性 ------------------------------ */
const catalog = JSON.parse(readFileSync(join(root, 'lib/catalog.json'), 'utf8'));
const tplIds = new Set(catalog.templates.map((t) => t.id));
const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
ok(Array.isArray(cases) && cases.length === 30, '黄金集 30 条', `count=${cases.length}`);
ok(new Set(cases.map((c) => c.id)).size === 30, '用例 id 唯一');
ok(new Set(cases.map((c) => c.intent)).size === 13, '覆盖 13 个意图');
ok(cases.every((c) => c.expect?.family && c.expect?.chosen), '每条用例都锁了 expect.family + expect.chosen');
const goldMissing = cases.filter((c) => !tplIds.has(c.expect?.chosen)).map((c) => c.id);
ok(goldMissing.length === 0, '黄金模板全部存在于 catalog.json', goldMissing.join(','));
const familyMismatch = cases.filter((c) => (catalog.templates.find((t) => t.id === c.expect?.chosen)?.family) !== c.expect?.family).map((c) => c.id);
ok(familyMismatch.length === 0, '黄金模板家族与 expect.family 一致', familyMismatch.join(','));

/* ------------------------------ 5) 真实回归结果与产物同步 ------------------------------ */
const resultPath = join(outDir, 'cases-result.json');
const scorePath = join(outDir, 'score.json');
const scoreTxtPath = join(outDir, 'score.txt');
ok(existsSync(resultPath), 'out/cases-result.json 存在（先跑 npm test）');
const rows = existsSync(resultPath) ? JSON.parse(readFileSync(resultPath, 'utf8')) : [];
const real = scoreRows(rows);
ok(real.total === 30 && rows.length === 30, '真实结果 30 条', `rows=${rows.length}`);
ok(real.pass === true && real.failed.length === 0, '真实结果四项全部达标 pass=true', JSON.stringify(real.failed));
ok(real.metrics.top1.hits === 30 && real.metrics.top3.hits === 30 && real.metrics.render.hits === 30 && real.metrics.footnote.hits === 30, '真实结果：Top1 30/30、Top3 30/30、渲染 30/30、脚注 30/30', JSON.stringify(real.metrics));
ok(real.intents.length === 13 && real.unlocked.length === 0, '真实结果：13 意图、无未锁黄金的用例');
ok(Object.values(real.byIntent).reduce((a, x) => a + x.cases, 0) === 30 && Object.values(real.byIntent).every((x) => x.top1 === x.cases && x.render === x.cases && x.footnote === x.cases), '分意图统计：每意图 top1/render/footnote 均等于用例数');
ok(real.records.every((r) => r.footnoteLines > 0 && r.footnoteOk && r.renderOk && r.top1), '逐条记录均为「黄金 Top1 + 渲染通过 + 脚注完整」');

ok(existsSync(scorePath) && existsSync(scoreTxtPath), 'out/score.json 与 out/score.txt 存在');
if (existsSync(scorePath)) {
  const saved = JSON.parse(readFileSync(scorePath, 'utf8'));
  ok(saved.total === 30 && saved.pass === true && saved.metrics.top1.hits === 30 && saved.metrics.footnote.hits === 30 && saved.targets?.top1 === 1, 'out/score.json 与实时跑分一致（30 条 / 四项 30 / 目标线）');
  ok(Array.isArray(saved.records) && saved.records.length === 30 && Array.isArray(saved.misses?.top1), 'out/score.json 带逐条记录与 misses');
}
if (existsSync(scoreTxtPath)) {
  const t = readFileSync(scoreTxtPath, 'utf8');
  ok(Object.values(METRIC_LABELS).every((l) => t.includes(l)) && t.includes('30 / 30') && t.includes('30 条用例') && t.includes('13 个意图') && t.includes('总判定：PASS'), 'out/score.txt 内容完整（四项 + 30/30 + 13 意图 + PASS）');
}

/* ------------------------------ toResultRow 形状 ------------------------------ */
const rowShape = toResultRow({
  c: { id: 'Z', name: 'n', intent: 'list', expect: { family: 'list', chosen: 't' } },
  sel: { family: 'list', vetoedCount: 2, weights: null, alternatives: [{ id: 'a1' }, { id: 'a2' }] },
  template: { id: 't' },
  footnote: { lines: 2 },
  footAudit: { okForDelivery: true },
  warnings: [],
  icons: { used: [{ keyword: 'k', name: 'n' }], misses: [] },
  validation: { ok: true, issues: [] },
});
ok(rowShape.id === 'Z' && rowShape.chosen === 't' && rowShape.alternatives.join(',') === 'a1,a2' && rowShape.footnoteLines === 2 && rowShape.footnoteAudit.okForDelivery === true && rowShape.ok === true && !('error' in rowShape), 'toResultRow：成功行字段齐全且无 error 键');
const rowErr = toResultRow({ c: { id: 'E', intent: 'list' }, error: 'bad', validation: { ok: false, issues: [{ code: 'exception' }] } });
ok(rowErr.id === 'E' && rowErr.error === 'bad' && rowErr.chosen === undefined && rowErr.alternatives === undefined && scoreRows([rowErr]).metrics.render.hits === 0, 'toResultRow：异常行带 error、渲染计失败');

/* ------------------------------ 6) CLI 正 / 负向 ------------------------------ */
rmSync(tmpDir, { recursive: true, force: true });
const cliOk = spawnSync(process.execPath, [join(root, 'scripts/score.mjs'), '--from', resultPath, '--out', tmpDir], { encoding: 'utf8', cwd: root });
ok(cliOk.status === 0 && /总判定：PASS/.test(cliOk.stdout) && existsSync(join(tmpDir, 'score.json')) && existsSync(join(tmpDir, 'score.txt')), 'CLI 正向：读 cases-result → 退出码 0 + PASS + 写 score.json/txt', `status=${cliOk.status}`);

const badRows = JSON.parse(readFileSync(resultPath, 'utf8')).map((r) => ({ ...r }));
const victim = badRows.find((r) => r.expect?.chosen && Array.isArray(r.alternatives) && r.alternatives.length);
victim.alternatives = [victim.expect.chosen, ...victim.alternatives.filter((x) => x !== victim.expect.chosen)];
victim.chosen = victim.alternatives.find((x) => x !== victim.expect.chosen);
writeFileSync(join(tmpDir, 'bad.json'), JSON.stringify(badRows));
const cliBad = spawnSync(process.execPath, [join(root, 'scripts/score.mjs'), '--from', join(tmpDir, 'bad.json'), '--out', tmpDir], { encoding: 'utf8', cwd: root });
const badScore = existsSync(join(tmpDir, 'score.json')) ? JSON.parse(readFileSync(join(tmpDir, 'score.json'), 'utf8')) : null;
ok(cliBad.status === 1 && /总判定：FAIL/.test(cliBad.stdout) && badScore?.pass === false && badScore.failed.join(',') === 'top1' && badScore.misses.top1.includes(victim.id), 'CLI 负向：把一条改漂移到备选 → 退出码 1 + 仅 top1 未达标 + misses 列出该用例', `status=${cliBad.status} failed=${badScore?.failed} miss=${badScore?.misses?.top1}`);

const cliRun = spawnSync(process.execPath, [join(root, 'scripts/score.mjs'), '--run', '--json', '--out', tmpDir], { encoding: 'utf8', cwd: root, timeout: 120000 });
let runJson = null;
try {
  runJson = JSON.parse(cliRun.stdout);
} catch {}
ok(cliRun.status === 0 && runJson?.pass === true && runJson.total === 30 && runJson.source === 'run' && runJson.metrics.footnote.hits === 30, 'CLI --run：重跑 30 条 → status 0、pass=true、source=run', runJson ? `status=${cliRun.status} pass=${runJson.pass}` : `status=${cliRun.status} stderr=${(cliRun.stderr || '').slice(0, 120)}`);

rmSync(tmpDir, { recursive: true, force: true });
ok(!existsSync(tmpDir), '临时目录 out/_score-check 已清理');

console.log(fails ? `\n${fails} 项未通过` : '\n黄金评测集跑分验收全部通过');
if (fails) process.exitCode = 1;
