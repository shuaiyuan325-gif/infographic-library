// 否决日志与权重闭环验收（P1-4）：
//   原因归一 / JSONL 读写与坏行容忍 / since 窗口 / 统计与建议 / apply 幂等与 dry-run
//   → 权重在 selectTemplate 生效（能翻转 Top1）→ makeCase 报 selection-drift 且提示权重
//   → reset 后 30 条回归选型恢复基线（不退化）→ CLI 全链路
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  SKILL_ROOT, DEFAULT_WEIGHTS_PATH,
  normalizeReason, parseSince, appendVeto, readVetoLog,
  summarizeVetoes, buildWeights, applyWeights, resetWeights, loadWeights, weightFor,
} from '../lib/veto-log.mjs';
import { selectTemplate } from '../lib/select.mjs';
import { makeCase } from '../scripts/make.mjs';
import { loadStyle } from '../lib/render.mjs';

let pass = 0;
let fails = 0;
const ok = (cond, label, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); }
  else { fails++; console.log(`  ✗ ${label}${extra ? `  [${extra}]` : ''}`); }
};

const tmp = mkdtempSync(join(tmpdir(), 'ig-veto-'));
const logPath = join(tmp, 'veto-log.jsonl');
const weightsPath = join(tmp, 'weights.json');
const cliLog = join(tmp, 'cli-log.jsonl');
const cliWeights = join(tmp, 'cli-weights.json');

const catalog = JSON.parse(readFileSync(join(SKILL_ROOT, 'lib/catalog.json'), 'utf8'));
const cases = JSON.parse(readFileSync(join(SKILL_ROOT, 'test/cases.json'), 'utf8'));
const caseA = cases.find((c) => c.id === 'A');
const ARROW = 'compare-binary-horizontal-badge-card-arrow';
const VS = 'compare-binary-horizontal-badge-card-vs';
const WATERFALL = 'list-waterfall-badge-card';

try {
  // ---------- 1. 原因归一 ----------
  console.log('\n[1] 原因归一 normalizeReason');
  const r1 = normalizeReason('太长');
  ok(r1.code === 'too-long' && r1.known && /太长/.test(r1.label), '中文原话「太长」→ too-long', JSON.stringify(r1));
  ok(normalizeReason('太挤').code === 'too-long', '别名「太挤」→ too-long');
  ok(normalizeReason('too-flashy').code === 'too-flashy', '原因码直接可用 too-flashy');
  ok(normalizeReason('结构不对').code === 'wrong-structure', '「结构不对」→ wrong-structure');
  const rUnk = normalizeReason('配色不搭');
  ok(rUnk.code === '配色不搭' && !rUnk.known && rUnk.raw === '配色不搭', '未知原因按原话记录（不丢信息）', JSON.stringify(rUnk));
  ok(normalizeReason('').code === 'other', '空原因 → other');

  // ---------- 2. 时间窗口 + JSONL 读写 ----------
  console.log('\n[2] JSONL 读写 / since 窗口 / 坏行容忍');
  const now = Date.now();
  const at = (daysAgo) => new Date(now - daysAgo * 86400000).toISOString();
  ok(parseSince('7d', now) === now - 7 * 86400000, 'parseSince 7d = now − 7 天');
  ok(parseSince('2w', now) === now - 14 * 86400000, 'parseSince 2w = now − 14 天');
  ok(parseSince(null, now) === null, 'parseSince null → 全部');
  let sinceErr = '';
  try { parseSince('abc', now); } catch (e) { sinceErr = e.message; }
  ok(/无法解析/.test(sinceErr), '非法 --since 明确报错', sinceErr);

  appendVeto({ case: 'A', chosen: ARROW, reason: '太长', picked: VS, note: '字太多', user: 'tester', ts: at(15), intent: 'compare' }, { logPath });
  appendVeto({ case: 'AA', chosen: ARROW, reason: '太花', picked: VS, ts: at(10), intent: 'compare' }, { logPath });
  appendVeto({ case: 'A', chosen: ARROW, reason: 'too-long', ts: at(5), intent: 'compare' }, { logPath });
  appendVeto({ case: 'J', chosen: WATERFALL, reason: '结构不对', picked: 'list-waterfall-compact-card', ts: at(3), intent: 'list' }, { logPath });
  appendVeto({ case: 'L', chosen: 'chart-column-simple', reason: '配色不搭', ts: at(1), intent: 'ranking' }, { logPath });

  const all = readVetoLog({ logPath, now });
  ok(all.total === 5 && all.malformed === 0, '追加 5 条 → 读回 5 条', `total=${all.total}`);
  const first = all.records[0];
  ok(first.case === 'A' && first.chosen === ARROW && first.reason === 'too-long' && first.reasonRaw === '太长' && first.picked === VS, '记录字段齐全（case/chosen/reason/picked/raw）', JSON.stringify({ c: first.case, r: first.reason, raw: first.reasonRaw }));
  ok(typeof first.id === 'string' && first.id.startsWith('v-'), '每条有 id');
  const w7 = readVetoLog({ logPath, since: '7d', now });
  ok(w7.total === 3 && w7.from && w7.records.every((x) => x._ts >= now - 7 * 86400000), 'since 7d 只留最近 3 条', `total=${w7.total}`);
  const w2 = readVetoLog({ logPath, since: '2w', now });
  ok(w2.total === 4, 'since 2w 留 4 条（排除 15 天前）', `total=${w2.total}`);

  const badLog = join(tmp, 'bad.jsonl');
  const goodLine = JSON.stringify({ ts: at(1), case: 'X', chosen: ARROW, reason: 'too-long' });
  writeFileSync(badLog, `not json\n{"case":"only-case"}\n${goodLine}\n`, 'utf8');
  const bad = readVetoLog({ logPath: badLog, now });
  ok(bad.total === 1 && bad.malformed === 2, '坏行跳过并计数，不影响好记录', `total=${bad.total} malformed=${bad.malformed}`);

  // ---------- 3. 统计与建议 ----------
  console.log('\n[3] 统计 summarizeVetoes + 建议');
  const s = summarizeVetoes({ logPath, now });
  ok(s.total === 5 && s.byReason.find((x) => x.code === 'too-long')?.count === 2, '按原因：too-long ×2', JSON.stringify(s.byReason.map((x) => `${x.code}:${x.count}`)));
  ok(s.byReason.find((x) => x.code === '配色不搭')?.count === 1, '未知原因原话进 byReason');
  const tArrow = s.byTemplate.find((x) => x.template === ARROW);
  ok(tArrow?.count === 3 && tArrow.picked[VS] === 2, '按模板：arrow 被否 3 次、改选 VS 2 次', JSON.stringify(tArrow?.reasons));
  const sPen = s.suggestions.find((x) => x.type === 'penalty' && x.template === ARROW);
  ok(sPen && sPen.delta === 20, '被否 3 次（阈值 2）→ 扣 20 分（(3−2+1)×10）', JSON.stringify(sPen));
  const sBoost = s.suggestions.find((x) => x.type === 'boost' && x.template === VS);
  ok(sBoost && sBoost.delta === 16, '改选 2 次 → 加 16 分（2×8）', JSON.stringify(sBoost));
  ok(s.suggestions.some((x) => x.type === 'review-veto' && x.template === WATERFALL), '「结构不对」→ review-veto 提示（人工加硬否决）');
  ok(!s.suggestions.some((x) => x.template === WATERFALL && x.type === 'penalty'), '只被否 1 次（<阈值）不扣分');
  ok(!s.suggestions.some((x) => x.template === 'chart-column-simple' && x.type !== 'review-veto'), '未知原因不触发 review-veto / 不扣分');
  const s7 = summarizeVetoes({ logPath, since: '7d', now });
  ok(s7.total === 3 && !s7.suggestions.some((x) => x.type === 'penalty' || x.type === 'boost'), '7 天窗口：arrow 只 1 次、VS 改选 0 次 → 无扣分/加分', JSON.stringify(s7.suggestions.map((x) => x.type)));
  const s2w = summarizeVetoes({ logPath, since: '2w', now });
  ok(s2w.suggestions.find((x) => x.type === 'penalty' && x.template === ARROW)?.delta === 10, '14 天窗口：arrow 2 次 → 扣 10 分', JSON.stringify(s2w.suggestions));
  ok(s2w.suggestions.find((x) => x.type === 'review-veto')?.template === WATERFALL, '14 天窗口：waterfall 的 review-veto 仍在');

  // ---------- 4. 权重生成 / 写入 / 幂等 / dry-run / 损坏 ----------
  console.log('\n[4] buildWeights / applyWeights / loadWeights');
  const ARROW_K = `compare::${ARROW}`;
  const VS_K = `compare::${VS}`;
  const built = buildWeights({ logPath, now });
  ok(built.penalties[ARROW_K] === 20 && built.boosts[VS_K] === 16 && built._meta.entries === 5 && built._meta.window === 'all', 'buildWeights 输出按意图隔离的 penalties/boosts/_meta', JSON.stringify({ ...built.penalties, ...built.boosts }));

  const ap = applyWeights({ logPath, weightsPath, now });
  ok(ap.written && existsSync(weightsPath), 'apply 写入 weights.json');
  ok(ap.diff.penalties.added[ARROW_K] === 20 && ap.diff.boosts.added[VS_K] === 16, '首次 diff：+penalty compare::arrow 20 / +boost compare::vs 16', JSON.stringify(ap.diff));
  const ap2 = applyWeights({ logPath, weightsPath, now });
  const noDiff = ['penalties', 'boosts'].every((k) => ['added', 'changed', 'removed'].every((d) => Object.keys(ap2.diff[k][d]).length === 0));
  ok(noDiff, '同一份日志重复 apply 幂等（diff 为空）');

  const dryFile = join(tmp, 'dry-weights.json');
  const dry = applyWeights({ logPath, weightsPath: dryFile, now, dryRun: true });
  ok(dry.dryRun && !dry.written && !existsSync(dryFile) && dry.weights.penalties[ARROW_K] === 20, 'dry-run 返回权重但不写文件');

  const loaded = loadWeights(weightsPath);
  ok(loaded.penalties[ARROW_K] === 20 && loaded.boosts[VS_K] === 16 && loaded._meta?.entries === 5, 'loadWeights 读回扣分/加分');
  ok(weightFor(ARROW, loaded, 'compare') === -20 && weightFor(VS, loaded, 'compare') === 16 && weightFor(ARROW, loaded, 'ranking') === 0 && weightFor('other-tpl', loaded, 'compare') === 0, 'weightFor：按意图隔离（compare 生效、跨意图 ranking 为 0）');
  // 兼容旧版纯 templateId 键兜底
  const legacyW = { penalties: { [ARROW]: 15 }, boosts: {} };
  ok(weightFor(ARROW, legacyW, 'compare') === -15 && weightFor(ARROW, legacyW) === -15, 'weightFor：兼容旧版纯 templateId 权重兜底');
  const badW = join(tmp, 'bad-weights.json');
  writeFileSync(badW, 'not json', 'utf8');
  let wErr = '';
  try { loadWeights(badW); } catch (e) { wErr = e.message; }
  ok(/不是合法 JSON/.test(wErr) && /reset/.test(wErr), '损坏的 weights.json 明确报错并指路 reset', wErr.slice(0, 50));

  // ---------- 5. 权重在选型里生效 ----------
  console.log('\n[5] 权重 → selectTemplate / makeCase');
  const base = selectTemplate(caseA, catalog, { weights: { penalties: {}, boosts: {} } });
  const baseVs = base.alternatives.find((a) => a.id === VS)?.score;
  ok(base.chosen.id === ARROW && base.weights === null && base.chosen.why.every((w) => !/否决日志/.test(w)), `无权重时基线：arrow ${base.chosen.score} 分、why 无权重字样`, JSON.stringify({ id: base.chosen.id, score: base.chosen.score }));
  const weighted = selectTemplate(caseA, catalog, { weightsPath });
  ok(weighted.chosen.id === VS, '权重生效：Top1 由 arrow 翻成 vs', JSON.stringify({ id: weighted.chosen.id, score: weighted.chosen.score }));
  ok(weighted.chosen.why.some((w) => /否决日志加分 \+16/.test(w)), 'chosen.why 写明「否决日志加分 +16」', weighted.chosen.why.join(' | '));
  ok(weighted.weights?.some((x) => x.id === ARROW && x.delta === -20) && weighted.weights?.some((x) => x.id === VS && x.delta === 16), 'sel.weights 列出生效项', JSON.stringify(weighted.weights));
  ok(weighted.chosen.score === baseVs + 16 && weighted.chosen.score > base.chosen.score - 20, `vs = 基线 ${baseVs} + 16 = ${baseVs + 16}，高于 arrow ${base.chosen.score} − 20 = ${base.chosen.score - 20}`, String(weighted.chosen.score));

  const prevEnv = process.env.IG_WEIGHTS;
  let mc = null;
  try {
    process.env.IG_WEIGHTS = weightsPath;
    mc = await makeCase(caseA, { outDir: null, style: loadStyle(), catalog });
  } finally {
    if (prevEnv === undefined) delete process.env.IG_WEIGHTS; else process.env.IG_WEIGHTS = prevEnv;
  }
  const drift = mc.validation.issues.find((i) => i.code === 'selection-drift');
  ok(!mc.validation.ok && !!drift, '带权重跑 makeCase：用例 A 报 selection-drift', JSON.stringify(mc.validation.issues.map((i) => i.code)));
  ok(!!drift && /否决日志权重生效/.test(drift.msg) && /veto-log\.mjs reset/.test(drift.msg), 'drift 文案提示哪些权重生效 + 怎么回滚', drift?.msg || '');

  // ---------- 6. reset 后回归不退化 ----------
  console.log('\n[6] reset → 30 条回归选型回到基线');
  resetWeights({ weightsPath });
  const afterReset = loadWeights(weightsPath);
  ok(Object.keys(afterReset.penalties).length === 0 && Object.keys(afterReset.boosts).length === 0 && afterReset._meta.entries === 0, 'reset 后权重为空（基线）');
  const resetSel = selectTemplate(caseA, catalog, { weightsPath });
  ok(resetSel.chosen.id === ARROW && resetSel.weights === null, 'reset 后用例 A 回到 arrow');

  const defaultW = loadWeights(DEFAULT_WEIGHTS_PATH);
  ok(defaultW && typeof defaultW.penalties === 'object' && typeof defaultW.boosts === 'object', '默认 lib/weights.json 可读（当前交付为空权重）');
  const mismatches = [];
  for (const c of cases) {
    const sel = selectTemplate(c, catalog, { weights: { penalties: {}, boosts: {} } });
    if (c.expect?.chosen && sel.chosen?.id !== c.expect.chosen) mismatches.push(`${c.id}:${sel.chosen?.id}≠${c.expect.chosen}`);
  }
  ok(mismatches.length === 0 && cases.length === 30, '30 条回归在空权重下 Top1 与 expect.chosen 全部一致（不退化）', mismatches.slice(0, 3).join(', '));

  // ---------- 7. CLI 全链路 ----------
  console.log('\n[7] CLI：add / stats / suggest / apply / reset / reasons');
  const node = process.execPath;
  const cli = (argv) => spawnSync(node, [join(SKILL_ROOT, 'scripts/veto-log.mjs'), ...argv], { encoding: 'utf8' });

  const addRun = cli(['add', '--case', 'A', '--reason', '太长', '--picked', VS, '--note', 'CLI 测试', '--log', cliLog, '--json']);
  let addJson = null;
  try { addJson = JSON.parse(addRun.stdout); } catch { /* 下面断言 */ }
  ok(addRun.status === 0 && addJson?.ok && addJson.record.chosen === ARROW && addJson.record.reason === 'too-long' && addJson.record.picked === VS, 'CLI add：自动带出当前选型 arrow / 原因归一 / 写日志', (addRun.stderr || addRun.stdout).slice(0, 120));

  const badAdd = cli(['add', '--case', 'A', '--chosen', 'not-a-real-template', '--reason', '太长', '--log', cliLog]);
  ok(badAdd.status !== 0 && /不在目录/.test(badAdd.stderr), 'CLI add：未知模板 id 拒绝写入', badAdd.stderr.trim().slice(0, 80));

  const stats1 = cli(['stats', '--log', cliLog, '--json']);
  const st1 = (() => { try { return JSON.parse(stats1.stdout); } catch { return null; } })();
  ok(stats1.status === 0 && st1?.total === 1 && st1.suggestions.length === 0, 'CLI stats：1 条记录、未到阈值无建议', (stats1.stderr || '').slice(0, 80));

  const stats1b = cli(['stats', '--log', cliLog, '--min', '1', '--json']);
  const st1b = (() => { try { return JSON.parse(stats1b.stdout); } catch { return null; } })();
  ok(stats1b.status === 0 && st1b?.suggestions.some((x) => x.type === 'penalty' && x.delta === 10) && st1b?.suggestions.some((x) => x.type === 'boost' && x.delta === 8), 'CLI stats --min 1：扣 10 / 加 8 建议');

  const sugRun = cli(['suggest', '--log', cliLog, '--min', '1', '--json']);
  const sug = (() => { try { return JSON.parse(sugRun.stdout); } catch { return null; } })();
  ok(sugRun.status === 0 && sug?.penalties[ARROW_K] === 10 && sug?.boosts[VS_K] === 8, 'CLI suggest 打印建议权重 JSON', (sugRun.stderr || '').slice(0, 80));

  const dryRun = cli(['apply', '--log', cliLog, '--min', '1', '--weights', cliWeights, '--dry-run', '--json']);
  ok(dryRun.status === 0 && !existsSync(cliWeights), 'CLI apply --dry-run 不落盘');
  const applyRun = cli(['apply', '--log', cliLog, '--min', '1', '--weights', cliWeights, '--json']);
  ok(applyRun.status === 0 && existsSync(cliWeights) && loadWeights(cliWeights).penalties[ARROW_K] === 10, 'CLI apply 写权重（compare::arrow −10 / compare::vs +8）');
  const resetRun = cli(['reset', '--weights', cliWeights, '--json']);
  ok(resetRun.status === 0 && Object.keys(loadWeights(cliWeights).penalties).length === 0, 'CLI reset 清空权重');

  const reasonsRun = cli(['reasons']);
  ok(reasonsRun.status === 0 && /too-long/.test(reasonsRun.stdout) && /太长/.test(reasonsRun.stdout), 'CLI reasons 列出原因码与中文别名');
  const listRun = cli(['list', '--log', cliLog, '--json']);
  ok(listRun.status === 0 && JSON.parse(listRun.stdout).total === 1, 'CLI list 可读日志');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n通过 ${pass} / ${pass + fails}`);
console.log(fails ? `\n${fails} 项未通过` : '\n否决日志验收全部通过');
if (fails) process.exitCode = 1;
