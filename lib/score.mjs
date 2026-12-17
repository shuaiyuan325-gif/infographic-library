// 黄金评测集自动跑分（P3-2）：
//   test/cases.json 的 30 条用例（每条带 expect.family + expect.chosen）= 黄金集；
//   把回归结果（cases-result.json 的行）折算成 4 个可跟踪指标：
//     top1    选型 Top1 命中率（chosen === 黄金模板）
//     top3    黄金模板是否落在 Top1 + 2 备选 之内（漂移但不至于丢）
//     render  渲染成功率（有选中模板且不含非选型类的校验错误）
//     footnote 脚注完整率（脚注至少有 1 行，且 footnoteAudit.okForDelivery = source + period 齐）
// 纯函数：不读文件、不渲染，便于验收测试合成各种失败；CLI 在 scripts/score.mjs。

export const GOLD_TARGETS = { top1: 1, top3: 1, render: 1, footnote: 1 };

export const METRIC_LABELS = {
  top1: 'Top1 命中率',
  top3: 'Top3 召回',
  render: '渲染成功率',
  footnote: '脚注完整率',
};

// 选型类错误单独由 top1/top3 衡量，不算「渲染失败」
export const SELECTION_ISSUE_CODES = ['selection-drift', 'expect-family'];

/** makeCase 的返回值 → cases-result.json 的行（run-cases 与 score CLI 共用同一形状） */
export function toResultRow(r) {
  const c = r.c || r.case || {};
  const row = {
    id: c.id,
    name: c.name,
    intent: c.intent,
    family: r.sel?.family,
    chosen: r.template?.id,
    expect: c.expect || null,
    alternatives: r.sel?.alternatives?.map((a) => a.id),
    vetoedCount: r.sel?.vetoedCount,
    weights: r.sel?.weights || null,
    footnoteLines: r.footnote?.lines ?? 0,
    icons: r.icons
      ? { used: r.icons.used.map((x) => `${x.keyword}→${x.name}`), misses: r.icons.misses.map((x) => x.keyword) }
      : null,
    warnings: r.warnings || [],
    footnoteAudit: r.footAudit || null,
    ok: r.validation?.ok ?? false,
    issues: r.validation?.issues || [],
  };
  if (r.error) row.error = r.error;
  return row;
}

/** 单条结果打分（不抛异常；缺字段按未命中处理） */
export function evaluateRow(row = {}) {
  const expect = row.expect || {};
  const goldChosen = expect.chosen || null;
  const goldFamily = expect.family || null;
  const chosen = row.chosen || null;
  const alternatives = Array.isArray(row.alternatives) ? row.alternatives.filter(Boolean) : [];
  const top3 = [...new Set([chosen, ...alternatives].filter(Boolean))].slice(0, 3);
  const rank = goldChosen ? top3.indexOf(goldChosen) + 1 : 0; // 0 = 未进 Top3
  const issues = Array.isArray(row.issues) ? row.issues : [];
  const hardIssues = issues.filter((i) => !SELECTION_ISSUE_CODES.includes(i?.code));
  const fa = row.footnoteAudit || {};
  const footnoteLines = Number(row.footnoteLines) || 0;
  return {
    id: row.id || '?',
    intent: row.intent || null,
    family: row.family || null,
    goldFamily,
    goldChosen,
    chosen,
    top3,
    rank,
    top1: !!goldChosen && chosen === goldChosen,
    top3Hit: !!goldChosen && rank > 0,
    familyHit: goldFamily ? row.family === goldFamily : true,
    renderOk: !!chosen && !row.error && hardIssues.length === 0,
    footnoteOk: !!fa.okForDelivery && footnoteLines > 0,
    footnoteLines,
    warnings: (Array.isArray(row.warnings) ? row.warnings : []).length,
    iconMiss: row.icons?.misses?.length || 0,
    issues: issues.map((i) => i?.code || String(i)),
  };
}

const rateOf = (hits, total) => (total > 0 ? hits / total : 0);

/**
 * @param {Array<object>} rows cases-result.json 形制的行
 * @param {{top1?:number, top3?:number, render?:number, footnote?:number}} [targets] 各指标最低达标线（0–1）
 */
export function scoreRows(rows, targets = GOLD_TARGETS) {
  const list = Array.isArray(rows) ? rows : [];
  const records = list.map(evaluateRow);
  const metric = (key, hitOf, totalOf) => {
    const total = totalOf(records);
    const hits = records.filter(hitOf).length;
    const rate = rateOf(hits, total);
    const target = typeof targets[key] === 'number' ? targets[key] : 1;
    return { hits, total, rate, target, pass: total > 0 && rate >= target };
  };
  const goldTotal = (rs) => rs.filter((r) => r.goldChosen).length;
  const metrics = {
    top1: metric('top1', (r) => r.top1, goldTotal),
    top3: metric('top3', (r) => r.top3Hit, goldTotal),
    render: metric('render', (r) => r.renderOk, (rs) => rs.length),
    footnote: metric('footnote', (r) => r.footnoteOk, (rs) => rs.length),
  };
  const misses = {
    top1: records.filter((r) => r.goldChosen && !r.top1).map((r) => r.id),
    top3: records.filter((r) => r.goldChosen && !r.top3Hit).map((r) => r.id),
    render: records.filter((r) => !r.renderOk).map((r) => r.id),
    footnote: records.filter((r) => !r.footnoteOk).map((r) => r.id),
  };
  const failed = Object.keys(metrics).filter((k) => !metrics[k].pass);
  const unlocked = records.filter((r) => !r.goldChosen).map((r) => r.id);
  const byIntent = {};
  for (const r of records) {
    const k = r.intent || 'unknown';
    byIntent[k] = byIntent[k] || { cases: 0, top1: 0, render: 0, footnote: 0 };
    byIntent[k].cases++;
    if (r.top1) byIntent[k].top1++;
    if (r.renderOk) byIntent[k].render++;
    if (r.footnoteOk) byIntent[k].footnote++;
  }
  return {
    total: records.length,
    intents: [...new Set(records.map((r) => r.intent).filter(Boolean))],
    targets,
    metrics,
    pass: records.length > 0 && failed.length === 0,
    failed,
    misses,
    unlocked,
    byIntent,
    records,
  };
}

export function formatScore(score) {
  const pct = (n) => `${(n * 100).toFixed(1)}%`;
  const vlen = (s) => [...String(s)].reduce((a, c) => a + (/[\u2E80-\uFFEF]/.test(c) ? 2 : 1), 0);
  const vpad = (s, w) => s + ' '.repeat(Math.max(0, w - vlen(s)));
  const lines = [`黄金评测集：${score.total} 条用例 / ${score.intents.length} 个意图`];
  for (const k of Object.keys(METRIC_LABELS)) {
    const m = score.metrics[k];
    lines.push(
      `${vpad(METRIC_LABELS[k], 12)} ${vpad(`${m.hits} / ${m.total}`, 9)} ${vpad(pct(m.rate), 7)}  目标 ≥ ${vpad(pct(m.target), 7)}  ${m.pass ? 'PASS' : 'FAIL'}`
    );
  }
  const miss = Object.entries(score.misses)
    .filter(([, ids]) => ids.length)
    .map(([k, ids]) => `${METRIC_LABELS[k]}：${ids.join('、')}`);
  lines.push(miss.length ? `未命中：${miss.join('；')}` : '未命中：无');
  if (score.unlocked?.length) lines.push(`未锁黄金模板（不计入 Top1/Top3 分母）：${score.unlocked.join('、')}`);
  lines.push(`总判定：${score.pass ? 'PASS' : 'FAIL' + (score.failed?.length ? `（未达标：${score.failed.map((k) => METRIC_LABELS[k] || k).join('、')}）` : '')}`);
  return lines.join('\n');
}
