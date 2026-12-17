#!/usr/bin/env node
// 否决日志 CLI（P1-4）：
//   add      记一条「用户否掉这次选型」→ logs/veto-log.jsonl
//   list     看日志
//   stats    按原因/意图/模板统计 + 权重调整建议（不写文件）
//   suggest  打印建议的 lib/weights.json 内容（不写文件）
//   apply    按日志聚合写 lib/weights.json（--dry-run 只预览）
//   reset    清空权重（回基线）
//   reasons  列出原因码 / 中文别名
// 用法：node scripts/veto-log.mjs <add|list|stats|suggest|apply|reset|reasons> [选项]
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SKILL_ROOT, DEFAULT_LOG_PATH, DEFAULT_WEIGHTS_PATH,
  VETO_REASONS, normalizeReason, parseSince,
  appendVeto, readVetoLog, summarizeVetoes, buildWeights, applyWeights, resetWeights, loadWeights,
} from '../lib/veto-log.mjs';
import { selectTemplate } from '../lib/select.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const has = (name) => args.includes(`--${name}`);
const value = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : undefined;
};
const num = (name, def) => {
  const v = value(name);
  if (v === undefined) return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} 需要非负数字，收到 "${v}"`);
  return n;
};
const logPath = value('log') || undefined;
const weightsPath = value('weights') || undefined;
const json = has('json');
const rel = (p) => {
  const s = String(p).replace(/\\/g, '/');
  const root = SKILL_ROOT.replace(/\\/g, '/') + '/';
  return s.startsWith(root) ? s.slice(root.length) : s;
};

function params() {
  return {
    logPath,
    since: value('since'),
    minCount: num('min', 2),
    penaltyPer: num('penalty-per', 10),
    maxPenalty: num('max-penalty', 40),
    boostPer: num('boost-per', 8),
    maxBoost: num('max-boost', 24),
  };
}

function usage(code = 0) {
  console.error(`用法：node scripts/veto-log.mjs <命令> [选项]
  add --case <A> --reason "太长" [--picked <改选的模板id>] [--chosen <模板id>] [--note "原话"] [--user <谁>]
      [--intent <意图>] [--shape '<json>'] [--log <path>] [--json]
  list   [--since 30d] [--log <path>] [--json]
  stats  [--since 30d] [--min 2] [--penalty-per 10] [--max-penalty 40] [--boost-per 8] [--max-boost 24] [--log <path>] [--json]
  suggest [同上] [--json]
  apply  [同上] [--weights <path>] [--dry-run] [--log <path>] [--json]
  reset  [--weights <path>] [--json]
  reasons [--json]
默认日志：${rel(DEFAULT_LOG_PATH)}；默认权重：${rel(DEFAULT_WEIGHTS_PATH)}`);
  process.exit(code);
}

function loadCatalog() {
  return JSON.parse(readFileSync(join(SKILL_ROOT, 'lib/catalog.json'), 'utf8'));
}
function loadCases() {
  const f = join(SKILL_ROOT, 'test/cases.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
}

function cmdAdd() {
  const caseId = value('case');
  const cat = loadCatalog();
  const tplIds = new Set(cat.templates.map((t) => t.id));
  let c = null;
  if (caseId) {
    c = loadCases().find((x) => x.id === caseId);
    if (!c) throw new Error(`test/cases.json 里没有用例 ${caseId}`);
  }
  const reasonIn = value('reason');
  if (!reasonIn) throw new Error('缺 --reason（如 --reason "太长" / "太花" / "不如原图" / "结构不对"）');
  const reason = normalizeReason(reasonIn);

  let selected = null;
  if (c) selected = selectTemplate(c, cat);
  const chosen = value('chosen') || (c ? selected.chosen?.id : null);
  if (!chosen) throw new Error('需要 --case <用例id> 或 --chosen <被否掉的模板id>');
  if (!tplIds.has(chosen)) throw new Error(`模板 id 不在目录里：${chosen}`);

  const picked = value('picked') || '';
  if (picked && !tplIds.has(picked)) throw new Error(`--picked 模板 id 不在目录里：${picked}`);

  let shape = c?.shape;
  if (value('shape')) {
    try { shape = JSON.parse(value('shape')); } catch { throw new Error('--shape 需要 JSON 对象，如 \'{"mustShowValue":true}\''); }
  }
  const rec = appendVeto({
    case: caseId || '',
    chosen,
    reason: reasonIn,
    note: value('note') || '',
    picked,
    user: value('user') || '',
    intent: value('intent') || c?.intent || '',
    family: c && selected ? selected.family : '',
    shape,
    alternatives: selected?.alternatives?.map((a) => a.id),
  }, { logPath });

  if (json) {
    console.log(JSON.stringify({ ok: true, log: rel(resolve(logPath || DEFAULT_LOG_PATH)), record: rec }, null, 2));
    return;
  }
  console.log(`已记入 ${rel(resolve(logPath || DEFAULT_LOG_PATH))}：`);
  console.log(`  ${rec.ts}  case=${rec.case || '-'}  否掉=${rec.chosen}  原因=${rec.reasonLabel}${rec.picked ? `  改选=${rec.picked}` : ''}${rec.note ? `  备注=${rec.note}` : ''}`);
  const s = summarizeVetoes({ logPath });
  const hit = s.byTemplate.find((t) => t.template === rec.chosen);
  console.log(`  该模板累计被否 ${hit?.count || 1} 次${hit && hit.count < s.params.minCount ? `（≥${s.params.minCount} 次后 apply 才会扣分）` : '（可 node scripts/veto-log.mjs apply 更新权重后 npm test）'}`);
}

function cmdList() {
  const r = readVetoLog({ logPath, since: value('since') });
  if (json) {
    console.log(JSON.stringify({ log: rel(r.logPath), total: r.total, malformed: r.malformed, from: r.from, records: r.records.map(({ _ts, ...x }) => x) }, null, 2));
    return;
  }
  console.log(`否决日志 ${rel(r.logPath)}：${r.total} 条${r.malformed ? `（跳过坏行 ${r.malformed}）` : ''}${r.from ? `，自 ${r.from.slice(0, 10)}` : ''}`);
  for (const x of r.records) {
    console.log(`  ${String(x.ts).slice(0, 10)}  ${String(x.case || '-').padEnd(4)}  ${String(x.chosen).padEnd(44)}  ${x.reasonLabel || x.reason}${x.picked ? ` → 改选 ${x.picked}` : ''}${x.note ? `  「${x.note}」` : ''}`);
  }
}

function printStats(s) {
  console.log(`否决日志：${rel(s.logPath)}  ·  窗口 ${s.window.since || 'all'}${s.window.from ? `（${s.window.from.slice(0, 10)} → ${s.window.to.slice(0, 10)}）` : ''}`);
  console.log(`记录 ${s.total} 条${s.malformed ? `（坏行 ${s.malformed}）` : ''}`);
  if (!s.total) { console.log('  （还没有记录；用户否掉选型时用 node scripts/veto-log.mjs add --case A --reason "太长"）'); return; }
  console.log('按原因：' + s.byReason.map((r) => `${r.label}×${r.count}`).join('  '));
  console.log('按意图：' + s.byIntent.map((r) => `${r.intent}×${r.count}`).join('  '));
  console.log('按模板（被否）：');
  for (const t of s.byTemplate) {
    const rs = Object.entries(t.reasons).map(([k, n]) => `${VETO_REASONS[k]?.label || k}×${n}`).join('、');
    console.log(`  ${String(t.count).padStart(2)}×  ${t.template.padEnd(46)}  ${rs}${Object.keys(t.picked).length ? `  → 改选 ${Object.entries(t.picked).map(([k, n]) => `${k}×${n}`).join('、')}` : ''}`);
  }
  if (s.picked.length) console.log('用户改选：' + s.picked.map((p) => `${p.template}×${p.count}`).join('  '));
  console.log(`建议（阈值 ≥${s.params.minCount} 次；每次扣 ${s.params.penaltyPer} 分上限 ${s.params.maxPenalty}；改选每次加 ${s.params.boostPer} 分上限 ${s.params.maxBoost}）：`);
  if (!s.suggestions.length) { console.log('  （暂无：同模板被否 / 改选还没到阈值）'); return; }
  const tag = { penalty: '扣分', boost: '加分', 'review-veto': '待加硬否决' };
  for (const x of s.suggestions) {
    console.log(`  [${tag[x.type] || x.type}] ${x.template}${x.delta ? ` ${x.type === 'penalty' ? '−' : '+'}${x.delta}` : ''} — ${x.why}`);
  }
}

function cmdStats() {
  const s = summarizeVetoes(params());
  if (json) { console.log(JSON.stringify(s, null, 2)); return; }
  printStats(s);
}

function cmdSuggest() {
  const w = buildWeights(params());
  console.log(JSON.stringify(w, null, 2));
}

function fmtDiff(diff) {
  const lines = [];
  for (const part of ['penalties', 'boosts']) {
    for (const [k, v] of Object.entries(diff[part].added)) lines.push(`  ${part} + ${k} = ${v}`);
    for (const [k, v] of Object.entries(diff[part].changed)) lines.push(`  ${part} ~ ${k}: ${v.from} → ${v.to}`);
    for (const [k, v] of Object.entries(diff[part].removed)) lines.push(`  ${part} - ${k}（原 ${v}）`);
  }
  return lines.length ? lines.join('\n') : '  （权重无变化）';
}

function cmdApply() {
  const r = applyWeights({ ...params(), weightsPath, dryRun: has('dry-run') });
  if (json) { console.log(JSON.stringify({ ...r, file: rel(r.file) }, null, 2)); return; }
  console.log(`${r.dryRun ? '[dry-run] 未写入' : '已写入'} ${rel(r.file)}  ·  entries=${r.weights._meta.entries}  ·  window=${r.weights._meta.window}`);
  console.log('权重：' + (Object.keys(r.weights.penalties).length || Object.keys(r.weights.boosts).length
    ? [...Object.entries(r.weights.penalties).map(([k, v]) => `扣 ${k} −${v}`), ...Object.entries(r.weights.boosts).map(([k, v]) => `加 ${k} +${v}`)].join('；')
    : '（空）'));
  console.log('相对旧权重：\n' + fmtDiff(r.diff));
  if (!r.dryRun) console.log('下一步：npm test 确认 30 条回归不退化；若报 selection-drift：确认是共识就更新用例 expect.chosen，不是就 node scripts/veto-log.mjs reset');
}

function cmdReset() {
  const r = resetWeights({ weightsPath });
  if (json) { console.log(JSON.stringify({ file: rel(r.file), cleared: true }, null, 2)); return; }
  console.log(`已清空权重：${rel(r.file)}（选型回到规则基线）`);
}

function cmdReasons() {
  if (json) { console.log(JSON.stringify(VETO_REASONS, null, 2)); return; }
  console.log('原因码（--reason 可写 code 或中文别名，未知原因按原话记录）：');
  for (const [code, d] of Object.entries(VETO_REASONS)) {
    console.log(`  ${code.padEnd(18)} ${d.label.padEnd(14)} 别名：${d.aliases.filter((a) => a !== code).slice(0, 4).join(' / ')}`);
    if (d.tip) console.log(`  ${' '.repeat(18)} → ${d.tip}`);
  }
}

try {
  switch (cmd) {
    case 'add': cmdAdd(); break;
    case 'list': cmdList(); break;
    case 'stats': cmdStats(); break;
    case 'suggest': cmdSuggest(); break;
    case 'apply': cmdApply(); break;
    case 'reset': cmdReset(); break;
    case 'reasons': cmdReasons(); break;
    case '-h': case '--help': case 'help': usage(0); break;
    default:
      console.error(cmd ? `未知命令：${cmd}` : '缺少命令');
      usage(1);
  }
} catch (e) {
  console.error('错误：' + e.message);
  process.exit(1);
}
