// 否决日志与权重迭代闭环（P1-4）：
//   logs/veto-log.jsonl 记「用户否掉了哪张图 / 为什么 / 改选了哪个」
//   → summarizeVetoes() 统计 → buildWeights()/applyWeights() 聚合出 lib/weights.json（扣分/加分）
//   → lib/select.mjs 打分时叠加权重 → 重跑回归确认不退化（退化就 reset）
// 只做「用户否掉选型」这一件事；结构性原因（结构不对）只给 review-veto 提示，硬否决规则仍写进 select.mjs 的 VETO。
import { existsSync, readFileSync, appendFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_LOG_PATH = join(SKILL_ROOT, 'logs/veto-log.jsonl');
export const DEFAULT_WEIGHTS_PATH = join(SKILL_ROOT, 'lib/weights.json');

export function defaultLogPath() {
  return process.env.IG_VETO_LOG || DEFAULT_LOG_PATH;
}

export function defaultWeightsPath() {
  return process.env.IG_WEIGHTS || DEFAULT_WEIGHTS_PATH;
}

// 原因归一：用户说中文原话，也能记成稳定的 code（统计/月度复盘按 code 聚合）
export const VETO_REASONS = {
  'too-long': {
    label: '太长 / 太挤',
    aliases: ['太长', '太长太挤', '字太多', '文字太多', '太挤', '太密', '太满', 'too-long', 'too-long-too-dense', 'dense'],
    tip: '优先精简版（id 带 simple / plain-text）或减少条目；单张图文字 ≤ 40 字更稳',
  },
  'too-flashy': {
    label: '太花 / 太艳',
    aliases: ['太花', '花哨', '太花哨', '太艳', '颜色太多', '太炫', 'too-flashy', 'flashy'],
    tip: '换低装饰结构，或把配色收敛到报告风（palette）',
  },
  'too-plain': {
    label: '太素 / 没重点',
    aliases: ['太素', '太简单', '太单调', '单调', '没重点', '太平', 'too-plain', 'plain'],
    tip: '换带徽标 / 层级强调的版本，或提高对比度',
  },
  'not-like-original': {
    label: '不像原图 / 不如原图',
    aliases: ['不如原图', '不像原图', '跟原来不一样', '不像我们的文档', '不像我的文档', '风格不对', 'not-like-original', 'style-mismatch'],
    tip: '先核配色与字体是否来自用户文档；再换结构更接近原图的模板',
  },
  'too-complex': {
    label: '太复杂 / 难懂',
    aliases: ['太复杂', '复杂', '难懂', '看不懂', '太绕', 'too-complex', 'complex'],
    tip: '减少层级 / 分支，换 family 内更直白的结构',
  },
  'too-empty': {
    label: '太空 / 单薄',
    aliases: ['太空', '单薄', '太寡淡', '没内容', 'too-empty', 'empty'],
    tip: '补数据项或换容量更大的模板（如 grid/badge）',
  },
  'wrong-structure': {
    label: '结构不对',
    aliases: ['结构不对', '形式不对', '类型不对', '选错类型', '不是我要的图', 'wrong-structure'],
    tip: '这类要在 lib/select.mjs 的 VETO 加硬否决（带人话 reason）并补一条带 expect 的回归用例',
  },
  other: {
    label: '其他',
    aliases: ['其他', '其它', 'other'],
    tip: '看 note 原话，判断要不要新增原因码',
  },
};

const ALIAS_INDEX = (() => {
  const m = new Map();
  const add = (k, code) => {
    const key = String(k).toLowerCase().replace(/\s+/g, '');
    if (key && !m.has(key)) m.set(key, code);
  };
  for (const [code, def] of Object.entries(VETO_REASONS)) {
    add(code, code);
    add(def.label, code);
    for (const a of def.aliases) add(a, code);
  }
  return m;
})();

/** 把用户原话/原因码归一成 {code, label, known, raw, tip}；未知原因按原文保留（不丢信息） */
export function normalizeReason(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { code: 'other', label: VETO_REASONS.other.label, known: false, raw: '', tip: VETO_REASONS.other.tip };
  const hit = ALIAS_INDEX.get(raw.toLowerCase().replace(/\s+/g, ''));
  if (hit) return { code: hit, label: VETO_REASONS[hit].label, known: true, raw, tip: VETO_REASONS[hit].tip };
  return { code: raw, label: raw, known: false, raw, tip: VETO_REASONS.other.tip };
}

/** 解析 --since：30d / 2w / 2026-12-01（本地/ISO 日期）/ epoch ms；null/'' → null（全部） */
export function parseSince(since, now = Date.now()) {
  if (since == null || since === '' || since === true || since === false) return null;
  if (since instanceof Date) {
    if (Number.isNaN(since.getTime())) throw new Error('无效的 since 日期');
    return since.getTime();
  }
  if (typeof since === 'number') {
    if (!Number.isFinite(since)) throw new Error('无效的 since 数值');
    return since;
  }
  const s = String(since).trim();
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([dwmy])$/i);
  if (m) {
    const unitDays = { d: 1, w: 7, m: 30, y: 365 }[m[2].toLowerCase()];
    return now - Number(m[1]) * unitDays * 86400000;
  }
  if (/^\d{10,}$/.test(s)) return Number(s);
  const t = Date.parse(s);
  if (Number.isNaN(t)) throw new Error(`无法解析 --since "${since}"（支持 30d / 2w / 2026-12-01）`);
  return t;
}

function resolveLogPath(logPath) {
  return logPath || defaultLogPath();
}

/** 追加一条否决记录（JSONL）；返回落盘记录 */
export function appendVeto(input, { logPath } = {}) {
  const rawReason = input?.reason ?? input?.reasonLabel ?? input?.reasonRaw;
  if (!input?.chosen) throw new Error('appendVeto: 缺 chosen（被否掉的模板 id）');
  if (!rawReason) throw new Error('appendVeto: 缺 reason（如「太长」「太花」「结构不对」）');
  const file = resolveLogPath(logPath);
  const now = input.now instanceof Date ? input.now : new Date();
  const ts = input.ts ? new Date(input.ts) : now;
  if (Number.isNaN(ts.getTime())) throw new Error(`appendVeto: 无效时间 "${input.ts}"`);
  const reason = normalizeReason(rawReason);
  const rec = {
    id: `v-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ts: ts.toISOString(),
    case: String(input.case || input.caseId || ''),
    intent: String(input.intent || ''),
    family: String(input.family || ''),
    chosen: String(input.chosen),
    reason: reason.code,
    reasonLabel: reason.label,
    reasonRaw: reason.raw,
    note: String(input.note || ''),
    picked: String(input.picked || ''),
    user: String(input.user || ''),
  };
  if (input.shape && typeof input.shape === 'object') rec.shape = input.shape;
  if (Array.isArray(input.alternatives) && input.alternatives.length) rec.alternatives = input.alternatives;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, JSON.stringify(rec) + '\n', 'utf8');
  return rec;
}

/** 读日志（容忍坏行；按 since 过滤 ts） */
export function readVetoLog({ logPath, since, now = Date.now() } = {}) {
  const file = resolveLogPath(logPath);
  const cutoff = parseSince(since, now);
  if (!existsSync(file)) return { records: [], malformed: 0, total: 0, from: null, logPath: file };
  const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  const records = [];
  let malformed = 0;
  for (const line of lines) {
    let r;
    try { r = JSON.parse(line); } catch { malformed++; continue; }
    if (!r || typeof r !== 'object' || !r.chosen || !r.reason) { malformed++; continue; }
    const t = Date.parse(r.ts || '');
    if (cutoff != null && !(t >= cutoff)) continue;
    records.push({ ...r, _ts: Number.isNaN(t) ? null : t });
  }
  return {
    records,
    malformed,
    total: records.length,
    from: cutoff != null ? new Date(cutoff).toISOString() : null,
    logPath: file,
  };
}

function topReasonLabels(reasons = {}) {
  return Object.entries(reasons)
    .sort((a, b) => b[1] - a[1])
    .map(([code, n]) => `${VETO_REASONS[code]?.label || code}×${n}`)
    .join('、');
}

/** 统计 + 给出可执行的权重调整建议（不落盘） */
export function summarizeVetoes({
  logPath,
  since,
  now = Date.now(),
  minCount = 2,
  penaltyPer = 10,
  maxPenalty = 40,
  boostPer = 8,
  maxBoost = 24,
} = {}) {
  const { records, malformed, logPath: file, from } = readVetoLog({ logPath, since, now });
  const byReason = new Map();
  const byIntent = new Map();
  const byTemplate = new Map();
  const byIntentTemplate = new Map(); // key = intent ? `${intent}::${tpl}` : tpl
  const picked = new Map();
  const pickedScoped = new Map(); // key = intent ? `${intent}::${tpl}` : tpl
  const scopeKey = (intent, tpl) => (intent ? `${intent}::${tpl}` : tpl);

  for (const r of records) {
    const reason = normalizeReason(r.reasonRaw || r.reason);
    const rk = reason.code;
    if (!byReason.has(rk)) byReason.set(rk, { code: rk, label: reason.label, count: 0, tip: reason.tip });
    byReason.get(rk).count++;

    const intent = r.intent || '(未填)';
    byIntent.set(intent, (byIntent.get(intent) || 0) + 1);

    if (!byTemplate.has(r.chosen)) {
      byTemplate.set(r.chosen, { template: r.chosen, count: 0, reasons: {}, picked: {}, lastAt: r.ts || null });
    }
    const t = byTemplate.get(r.chosen);
    t.count++;
    t.reasons[rk] = (t.reasons[rk] || 0) + 1;
    if (r.ts && (!t.lastAt || r.ts > t.lastAt)) t.lastAt = r.ts;

    const sk = scopeKey(r.intent || '', r.chosen);
    if (!byIntentTemplate.has(sk)) {
      byIntentTemplate.set(sk, { key: sk, intent: r.intent || '', template: r.chosen, count: 0, reasons: {} });
    }
    const st = byIntentTemplate.get(sk);
    st.count++;
    st.reasons[rk] = (st.reasons[rk] || 0) + 1;

    if (r.picked && r.picked !== r.chosen) {
      t.picked[r.picked] = (t.picked[r.picked] || 0) + 1;
      picked.set(r.picked, (picked.get(r.picked) || 0) + 1);
      const pk = scopeKey(r.intent || '', r.picked);
      pickedScoped.set(pk, (pickedScoped.get(pk) || 0) + 1);
    }
  }

  const suggestions = [];
  for (const st of [...byIntentTemplate.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))) {
    if (st.count >= minCount) {
      const delta = Math.min(maxPenalty, (st.count - minCount + 1) * penaltyPer);
      suggestions.push({
        type: 'penalty',
        key: st.key,
        intent: st.intent,
        template: st.template,
        delta,
        count: st.count,
        why: `${st.intent ? `[${st.intent}] ` : ''}被否 ${st.count} 次（${topReasonLabels(st.reasons)}）→ 选型打分 −${delta}`,
      });
    }
  }
  for (const t of [...byTemplate.values()].sort((a, b) => b.count - a.count || a.template.localeCompare(b.template))) {
    const wrong = t.reasons['wrong-structure'] || 0;
    if (wrong > 0) {
      suggestions.push({
        type: 'review-veto',
        template: t.template,
        count: wrong,
        why: `被指「结构不对」×${wrong} → 考虑在 lib/select.mjs 的 VETO 加硬否决（带人话 reason）并补回归用例`,
      });
    }
  }
  // 用户改选过的模板给加分（按意图隔离，避免跨意图污染）
  for (const [pk, count] of [...pickedScoped.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    if (count >= minCount) {
      const delta = Math.min(maxBoost, count * boostPer);
      const sepIdx = pk.indexOf('::');
      const intent = sepIdx >= 0 ? pk.slice(0, sepIdx) : '';
      const tpl = sepIdx >= 0 ? pk.slice(sepIdx + 2) : pk;
      suggestions.push({
        type: 'boost',
        key: pk,
        intent,
        template: tpl,
        delta,
        count,
        why: `${intent ? `[${intent}] ` : ''}用户主动改选 ${count} 次 → 选型打分 +${delta}`,
      });
    }
  }

  return {
    total: records.length,
    malformed,
    logPath: file,
    window: {
      since: since ?? null,
      from: from || null,
      to: new Date(now).toISOString(),
    },
    byReason: [...byReason.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)),
    byIntent: [...byIntent.entries()].map(([intent, count]) => ({ intent, count })).sort((a, b) => b.count - a.count),
    byTemplate: [...byTemplate.values()].sort((a, b) => b.count - a.count || a.template.localeCompare(b.template)),
    picked: [...picked.entries()].map(([template, count]) => ({ template, count })).sort((a, b) => b.count - a.count),
    suggestions,
    params: { minCount, penaltyPer, maxPenalty, boostPer, maxBoost },
  };
}

function dictFromSuggestions(suggestions, type) {
  const out = {};
  for (const s of suggestions) if (s.type === type) out[s.key || s.template] = s.delta;
  return out;
}

/** 由日志聚合出权重对象（确定性：同一份日志 + 同一窗口 → 同一份权重） */
export function buildWeights(opts = {}) {
  const s = summarizeVetoes(opts);
  return {
    _meta: {
      note: '由 scripts/veto-log.mjs apply 从 logs/veto-log.jsonl 聚合生成；勿手改（改日志后重新 apply，或 reset 清空）',
      source: s.logPath,
      window: s.window.since || 'all',
      entries: s.total,
      generatedAt: new Date(opts.now ?? Date.now()).toISOString(),
      params: s.params,
    },
    penalties: dictFromSuggestions(s.suggestions, 'penalty'),
    boosts: dictFromSuggestions(s.suggestions, 'boost'),
  };
}

const clampScore = (v) => Math.max(0, Math.min(100, Number(v) || 0));

/** 读 lib/weights.json（缺失 = 空权重）；不缓存，测试/CLI 可随时改路径 */
export function loadWeights(weightsPath) {
  const file = weightsPath || defaultWeightsPath();
  if (!existsSync(file)) return { penalties: {}, boosts: {}, _meta: null, file: null };
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`权重文件 ${file} 不是合法 JSON（${e.message}）；修复它或运行 node scripts/veto-log.mjs reset`);
  }
  const clean = (obj) => {
    const out = {};
    if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        const n = clampScore(v);
        if (n > 0) out[k] = n;
      }
    }
    return out;
  };
  return { penalties: clean(raw.penalties), boosts: clean(raw.boosts), _meta: raw._meta || null, file };
}

/** 某模板的权重净调整：加分 − 扣分；优先按 intent::templateId 查，兼容旧版纯 templateId 兜底 */
export function weightFor(templateId, weights, intent = '') {
  if (!weights) return 0;
  const scoped = intent ? `${intent}::${templateId}` : '';
  const pickVal = (dict) => {
    if (!dict) return 0;
    if (scoped && Object.prototype.hasOwnProperty.call(dict, scoped)) return Number(dict[scoped]) || 0;
    if (Object.prototype.hasOwnProperty.call(dict, templateId)) return Number(dict[templateId]) || 0;
    return 0;
  };
  return pickVal(weights.boosts) - pickVal(weights.penalties);
}

function diffDict(oldD = {}, newD = {}) {
  const added = {};
  const changed = {};
  const removed = {};
  for (const [k, v] of Object.entries(newD)) {
    if (!(k in oldD)) added[k] = v;
    else if (oldD[k] !== v) changed[k] = { from: oldD[k], to: v };
  }
  for (const [k, v] of Object.entries(oldD)) if (!(k in newD)) removed[k] = v;
  return { added, changed, removed };
}

/** 聚合 → 写 lib/weights.json；dryRun 只返回不写 */
export function applyWeights({ logPath, weightsPath, dryRun = false, ...opts } = {}) {
  const file = weightsPath || defaultWeightsPath();
  const old = existsSync(file) ? loadWeights(file) : { penalties: {}, boosts: {} };
  const weights = buildWeights({ logPath, ...opts });
  const diff = {
    penalties: diffDict(old.penalties, weights.penalties),
    boosts: diffDict(old.boosts, weights.boosts),
  };
  if (!dryRun) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(weights, null, 2) + '\n', 'utf8');
  }
  return { file, written: !dryRun, dryRun, weights, diff };
}

export function emptyWeights() {
  return {
    _meta: {
      note: '由 scripts/veto-log.mjs apply 从 logs/veto-log.jsonl 聚合生成；空 = 不干预选型',
      source: DEFAULT_LOG_PATH.replace(/\\/g, '/').replace(/^.*\/infographic-library\//, ''),
      window: 'all',
      entries: 0,
      generatedAt: null,
    },
    penalties: {},
    boosts: {},
  };
}

/** 清空权重（写回空权重文件；remove=true 直接删文件） */
export function resetWeights({ weightsPath, remove = false } = {}) {
  const file = weightsPath || defaultWeightsPath();
  if (remove) {
    rmSync(file, { force: true });
    return { file, cleared: true, removed: true, weights: emptyWeights() };
  }
  mkdirSync(dirname(file), { recursive: true });
  const weights = emptyWeights();
  writeFileSync(file, JSON.stringify(weights, null, 2) + '\n', 'utf8');
  return { file, cleared: true, removed: false, weights };
}
