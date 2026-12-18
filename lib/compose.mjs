// 编排层（P2-1）纯函数：一段话 + 数据集 → 抽 claim / evidence / caveat → 判 1 张图或 1 主 + N 辅 → 图计划 + 讲稿—图元素对应表
// 本文件不渲染、不读 catalog：只做 DSL 解析、数据集→DSL、意图推断、句子匹配与计划；渲染/落盘在 scripts/compose.mjs。
//
// 输入 brief（也见 test/brief-example.json）：
// {
//   id, title,
//   text: "一段汇报稿（会按 。！？； 换行拆句）",
//   footnote?: { source, period, definition, note },   // 数据集没自己的 footnote 时共用
//   datasets: [ {
//     id, name?, title?, desc?, keywords?: ["…"],
//     intent?: "compare" | "trend" | … | "steps" | "process" | "timeline" | "conversion" | "hierarchy" | "relation" | "quadrant" | "list",
//     footnote?, mustShowValue?, incremental?, noIcon?, prefer?, mustShow?,
//     // A. 结构化数据（推荐）：kind + 字段
//     kind: "compare" | "series" | "list" | "sequence" | "tree" | "relation",
//     sides / items / values / root / nodes+relations,   // 见 datasetToDsl
//     // B. 或者直接给现成数据块
//     dsl: "data\n  title …\n  lists …",
//   } ]
// }

export const ROLE_ZH = { claim: '结论', evidence: '证据', caveat: '口径', background: '背景' };
export const CHART_ROLE_ZH = { main: '主图', support: '辅图' };

export function slugId(s, fallback = 'chart') {
  const out = String(s ?? '').trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return out || fallback;
}

/** 拆句：按 。！？； 与换行；数组输入逐项拼接（每项可当作独立段落） */
export function splitSentences(text) {
  const raw = Array.isArray(text) ? text.join('\n') : String(text ?? '');
  return raw
    .split(/\n+/)
    .flatMap((par) => par.match(/[^。！？；!?;]+[。！？；!?;]?/g) || [])
    .map((s) => s.trim())
    .filter((s) => s.replace(/[\s。！？；!?;]/g, '').length > 0);
}

// ───────────────────────── DSL 解析（只为编排层拿标题/标签/数值/结构，不替代引擎解析） ─────────────────────────

const MAIN_KEY_ORDER = ['compares', 'values', 'lists', 'sequences', 'nodes', 'root', 'items'];
const MAIN_KEY_SET = new Set([...MAIN_KEY_ORDER, 'relations']);

function parseKV(line) {
  const m = line.match(/^([A-Za-z_][\w-]*)\s+(.*)$/);
  if (!m) return { key: line.trim(), val: '' };
  return { key: m[1], val: m[2].trim() };
}

function parseItemLine(s) {
  const item = { fields: {}, children: [] };
  const kv = s.match(/^([A-Za-z_][\w-]*)\s+(.*)$/);
  if (kv && ['label', 'id', 'value', 'desc', 'icon', 'step'].includes(kv[1])) item.fields[kv[1]] = kv[2].trim();
  else item.fields.label = s;
  return item;
}

/**
 * 解析 `data` 块成轻度结构：{ title, desc, mainKey, topItems, items:[{label,value,depth}], labels, values, relations, rootNode }
 * 支持 compare/values/lists/sequences/nodes+relations/root 树/items 层；不认识的写法忽略而不是报错（真正校验由引擎+validate 完成）。
 */
export function parseDslData(dsl) {
  const text = String(dsl ?? '').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  const dataIdx = lines.findIndex((l) => /^\s*data\s*$/.test(l));
  const body = dataIdx >= 0 ? lines.slice(dataIdx + 1) : lines;

  const root = { fields: {}, sections: {}, sectionOrder: [] };
  let curSec = null;
  const stack = [];

  const kick = (key) => {
    if (!root.sections[key]) {
      root.sections[key] = { key, items: [], rootNode: null, lines: [], meta: {} };
      root.sectionOrder.push(key);
    }
    curSec = root.sections[key];
    if (key === 'root' && !curSec.rootNode) curSec.rootNode = { fields: {}, children: [] };
    stack.length = 0;
    return curSec;
  };

  for (const raw of body) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.match(/^\s*/)[0].length;
    const line = raw.trim();

    // 关系行：`plan - 合作 -> brand`（relations 段内不按 key/val 解析）
    if (curSec && curSec.key === 'relations' && /->/.test(line) && !line.startsWith('- ')) {
      curSec.lines.push(line);
      continue;
    }

    if (line.startsWith('- ')) {
      const item = parseItemLine(line.slice(2).trim());
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const parent = stack.length ? stack[stack.length - 1].item : null;
      if (parent) parent.children.push(item);
      else if (curSec && curSec.key === 'root' && curSec.rootNode) curSec.rootNode.children.push(item);
      else {
        if (!curSec) kick('items');
        curSec.items.push(item);
      }
      stack.push({ indent, item });
      continue;
    }

    const { key, val } = parseKV(line);
    if (!val && MAIN_KEY_SET.has(key)) {
      kick(key);
      continue;
    }
    if (key === 'children') continue; // 容器标记，子项靠缩进归到当前项
    if (key === 'items' && curSec && curSec.key !== 'items') {
      // 少数模板在条目下写 items 作为子容器；同样只是标记
      continue;
    }

    const topItem = stack.length ? stack[stack.length - 1].item : null;
    if (topItem) {
      topItem.fields[key] = val;
      continue;
    }
    if (curSec && curSec.key === 'root' && curSec.rootNode) {
      curSec.rootNode.fields[key] = val;
      continue;
    }
    if (curSec && indent > 0 && curSec.key !== 'relations') {
      // 段内元信息（如 sequences 下的 `order desc`）
      curSec.meta[key] = val;
      continue;
    }
    root.fields[key] = val;
  }

  const items = [];
  const labels = [];
  const values = [];
  const seenLabel = new Set();
  const walk = (node, depth) => {
    const f = node.fields || {};
    const label = f.label != null ? String(f.label).trim() : '';
    const value = f.value != null ? String(f.value).trim() : '';
    if (label || value) {
      items.push({ label, value, depth, desc: f.desc || '', icon: f.icon || '', id: f.id || '' });
    }
    if (label && !seenLabel.has(label)) {
      seenLabel.add(label);
      labels.push(label);
    }
    if (value) values.push(value);
    for (const ch of node.children || []) walk(ch, depth + 1);
  };

  const mainKey = MAIN_KEY_ORDER.find((k) => root.sections[k] && (root.sections[k].items.length || root.sections[k].rootNode));
  const mainSec = mainKey ? root.sections[mainKey] : null;
  if (mainSec) {
    if (mainSec.key === 'root' && mainSec.rootNode) walk(mainSec.rootNode, 0);
    else for (const it of mainSec.items) walk(it, 1);
  }
  // 其他段（如多字段并存）也纳入标签/数值，便于匹配讲稿
  for (const key of root.sectionOrder) {
    const sec = root.sections[key];
    if (sec === mainSec) continue;
    if (sec.rootNode) walk(sec.rootNode, 0);
    else for (const it of sec.items) walk(it, 1);
  }

  const topItems = mainKey === 'root' ? (mainSec?.rootNode ? [mainSec.rootNode] : []) : mainSec?.items || [];

  return {
    title: root.fields.title || '',
    desc: root.fields.desc || '',
    mainKey: mainKey || null,
    sectionKeys: root.sectionOrder,
    topItems,
    rootNode: mainKey === 'root' ? mainSec?.rootNode || null : null,
    items,
    labels,
    values,
    relations: root.sections.relations?.lines || [],
  };
}

function countLeaves(node) {
  if (!node) return 0;
  const kids = node.children || [];
  if (!kids.length) return node === undefined ? 0 : 1;
  return kids.reduce((a, ch) => a + countLeaves(ch), 0);
}

// ───────────────────────── 数据集 → DSL 块 ─────────────────────────

function normKind(kind) {
  const k = String(kind || '').trim().toLowerCase();
  const map = {
    chart: 'series', series: 'series', values: 'series', trend: 'series', composition: 'series', ranking: 'series', distribution: 'series',
    compare: 'compare', compares: 'compare', quadrant: 'quadrant', swot: 'compare',
    list: 'list', lists: 'list',
    sequence: 'sequence', sequences: 'sequence', steps: 'sequence', process: 'sequence', timeline: 'sequence', conversion: 'sequence',
    tree: 'tree', hierarchy: 'tree',
    relation: 'relation',
  };
  return map[k] || k;
}

function guessKind(ds, factsForGuess) {
  if (ds.kind) return normKind(ds.kind);
  if (ds.sides || ds.compares || ds.roots) return 'compare';
  if (ds.root || ds.tree) return 'tree';
  if (ds.nodes || ds.relations) return 'relation';
  if (ds.items) {
    if (ds.intent === 'compare' || ds.intent === 'quadrant') return 'compare';
    if (['steps', 'process', 'timeline', 'conversion'].includes(ds.intent)) return 'sequence';
    if (['trend', 'composition', 'ranking', 'distribution'].includes(ds.intent)) return 'series';
    return 'list';
  }
  if (ds.values) return 'series';
  if (factsForGuess) {
    const map = { values: 'series', compares: 'compare', lists: 'list', sequences: 'sequence', root: 'tree', nodes: 'relation', items: 'list' };
    if (factsForGuess.mainKey && map[factsForGuess.mainKey]) return map[factsForGuess.mainKey];
  }
  return 'list';
}

function emitItem(lines, indent, it) {
  const I = ' '.repeat(indent);
  lines.push(`${I}- label ${it.label}`);
  for (const f of ['value', 'desc', 'icon', 'id', 'step']) {
    if (it[f] != null && it[f] !== '') lines.push(`${' '.repeat(indent + 2)}${f} ${it[f]}`);
  }
  const kids = it.children || it.items;
  if (Array.isArray(kids) && kids.length) {
    lines.push(`${' '.repeat(indent + 2)}children`);
    for (const k of kids) emitItem(lines, indent + 4, k);
  }
}

function emitCompareSide(lines, side) {
  lines.push(`${' '.repeat(4)}- label ${side.label}`);
  for (const f of ['icon', 'desc', 'value']) {
    if (side[f] != null && side[f] !== '') lines.push(`${' '.repeat(6)}${f} ${side[f]}`);
  }
  const kids = side.children || side.items;
  if (Array.isArray(kids) && kids.length) {
    lines.push(`${' '.repeat(6)}children`);
    for (const k of kids) emitItem(lines, 8, k);
  }
}

function normalizeRawDsl(raw) {
  const lines = String(raw).replace(/\r\n?/g, '\n').split('\n');
  const i = lines.findIndex((l) => /^\s*data\s*$/.test(l));
  return (i >= 0 ? lines.slice(i) : ['data', ...lines]).join('\n').replace(/\s+$/, '');
}

/**
 * 数据集 → `data` 块文本。
 * 支持直接给 `dsl`（只取 data 段），或用 kind + 结构化字段：
 *   series:   { items: [{label, value, desc?, icon?}] } 或 { values: [...] }
 *   compare:  { sides: [{label, desc?, icon?, children: [...]}] }（quadrant 用 4 个无 children 的 side）
 *   list:     { items: [...] }
 *   sequence: { items: [...], order? }
 *   tree:     { root: {label, value?, desc?, children: [...]} }
 *   relation: { nodes: [{id, label, icon?}], relations: [{from, to, label?}] }
 */
export function datasetToDsl(ds) {
  if (typeof ds?.dsl === 'string' && ds.dsl.trim()) return normalizeRawDsl(ds.dsl);

  const kind = guessKind(ds);
  const lines = ['data'];
  if (ds.title) lines.push(`  title ${ds.title}`);
  if (ds.desc) lines.push(`  desc ${ds.desc}`);

  if (kind === 'series') {
    const items = ds.items || ds.values || [];
    lines.push('  values');
    for (const it of items) {
      const obj = typeof it === 'string' ? { label: it } : it;
      lines.push(`    - label ${obj.label}`);
      for (const f of ['value', 'desc', 'icon']) if (obj[f] != null && obj[f] !== '') lines.push(`      ${f} ${obj[f]}`);
    }
  } else if (kind === 'compare') {
    const sides = ds.sides || ds.compares || ds.roots || ds.items || [];
    lines.push('  compares');
    for (const s of sides) emitCompareSide(lines, s);
  } else if (kind === 'list' || kind === 'sequence') {
    const items = ds.items || [];
    lines.push(kind === 'list' ? '  lists' : '  sequences');
    if (kind === 'sequence' && ds.order) lines.push(`    order ${ds.order}`);
    for (const it of items) emitItem(lines, 4, it);
  } else if (kind === 'tree') {
    const root = ds.root || ds.tree || { label: ds.title || 'root', children: [] };
    lines.push('  root');
    lines.push(`    label ${root.label}`);
    for (const f of ['value', 'desc', 'icon', 'id']) if (root[f] != null && root[f] !== '') lines.push(`    ${f} ${root[f]}`);
    const kids = root.children || root.items || [];
    if (kids.length) {
      lines.push('    children');
      for (const k of kids) emitItem(lines, 6, k);
    }
  } else if (kind === 'relation') {
    const nodes = ds.nodes || [];
    const relations = ds.relations || [];
    lines.push('  nodes');
    for (const n of nodes) {
      lines.push(`    - id ${n.id}`);
      lines.push(`      label ${n.label}`);
      if (n.icon) lines.push(`      icon ${n.icon}`);
    }
    lines.push('  relations');
    for (const r of relations) {
      const from = r.from ?? r.source ?? r.a;
      const to = r.to ?? r.target ?? r.b;
      lines.push(`    ${from} - ${r.label || ''} -> ${to}`.replace(/\s+->/, ' ->'));
    }
  } else {
    // quadrant 或未知：按 compare 写法兜底
    const sides = ds.sides || ds.items || [];
    lines.push('  compares');
    for (const s of sides) emitCompareSide(lines, s);
  }
  return lines.join('\n');
}

// ───────────────────────── 意图 / 形态推断 ─────────────────────────

function timeLike(labels) {
  const re = /^(?:20\d{2}(?:[-/.年]\d{1,2})?|Q[1-4]|[一二三四]季度|第?[一二三四1-4]季度|\d{1,2}\s*[月季年])/;
  return labels.length > 0 && labels.every((l) => re.test(String(l).trim()));
}

const SEQ_HINTS = [
  ['timeline', /时间线|里程碑|年表|时间轴|进度节点/],
  ['conversion', /转化|漏斗|线索|获客|签约率/],
  ['process', /流程|工序|SOP|作业|生产|交付流程|操作步骤/],
];

export function inferIntent(ds, facts) {
  if (ds?.intent) return ds.intent;
  const f = facts || parseDslData(datasetToDsl(ds));
  const kind = guessKind(ds, f);
  const ctx = `${f.title} ${f.desc} ${ds.title || ''} ${ds.desc || ''} ${ds.name || ''}`;
  if (kind === 'quadrant') return 'quadrant';
  if (kind === 'compare') {
    const noChildren = f.topItems.length === 4 && f.topItems.every((it) => !(it.children || []).length);
    if (noChildren && /象限|横轴|纵轴/.test(ctx)) return 'quadrant';
    return 'compare';
  }
  if (kind === 'series') {
    if (/构成|占比|份额|结构/.test(ctx) || ds.composition) return 'composition';
    const topLabels = f.items.filter((x) => x.depth === 1 && x.label).map((x) => x.label);
    if (timeLike(topLabels) && topLabels.length >= 4) return 'trend';
    return 'ranking';
  }
  if (kind === 'list') return 'list';
  if (kind === 'sequence') {
    for (const [it, re] of SEQ_HINTS) if (re.test(ctx)) return it;
    return 'steps';
  }
  if (kind === 'tree') return 'hierarchy';
  if (kind === 'relation') return 'relation';
  return 'list';
}

function buildShape(ds, facts, intent) {
  const values = facts.values.slice(0, 12);
  const negative = facts.items.some((it) => /^\s*[-−]/.test(String(it.value || '')));
  let n = facts.topItems.length;
  if (intent === 'hierarchy' && facts.rootNode) n = countLeaves(facts.rootNode);
  const shape = {
    n,
    mustShowValue: ds.mustShowValue ?? values.length > 0,
    values,
  };
  if (intent === 'compare') shape.twoSides = facts.topItems.length === 2;
  if (intent === 'quadrant') shape.quadrant = true;
  if (intent === 'relation') shape.relations = true;
  if (intent === 'trend') shape.timePoints = n;
  if (negative) shape.negative = true;
  if (ds.incremental || (intent === 'list' && negative)) shape.incremental = true;
  if (ds.noIcon) shape.noIcon = true;
  if (ds.shape && typeof ds.shape === 'object') Object.assign(shape, ds.shape);
  return shape;
}

function pickExpectText(facts) {
  const out = [];
  const push = (l) => {
    const s = String(l ?? '').trim();
    if (s && s.length <= 24 && !out.includes(s)) out.push(s);
  };
  if (facts.rootNode) {
    push(facts.rootNode.fields?.label);
    for (const ch of facts.rootNode.children || []) push(ch.fields?.label);
  }
  for (const it of facts.topItems) push(it.fields?.label);
  for (const it of facts.items) push(it.label);
  return out.slice(0, 6);
}

// ───────────────────────── 句子 ↔ 数据集匹配 ─────────────────────────

function normText(s) {
  return String(s ?? '').replace(/\s+/g, '').toLowerCase();
}

function uniqueStrings(arr) {
  const seen = new Set();
  const out = [];
  for (const s of arr) {
    const v = String(s ?? '').trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

function datasetInfo(ds, i, dsl, facts, intent, chartId, title) {
  const keywords = uniqueStrings([...(Array.isArray(ds.keywords) ? ds.keywords : ds.keywords ? [ds.keywords] : [])]);
  const names = uniqueStrings([ds.name, ds.title, facts.title]).filter((x) => x.length >= 2);
  const labels = uniqueStrings(facts.items.map((it) => it.label)).filter((x) => x.length >= 2);
  const values = uniqueStrings(facts.values);
  return { ds, i, dsl, facts, intent, chartId, title, keywords, names, labels, values, shape: buildShape(ds, facts, intent) };
}

/** 一句话对单个数据集的命中：关键词/名称/标签/数值（都去空格做包含匹配） */
export function matchSentence(sentence, info) {
  const s = normText(sentence);
  const hits = { keywords: [], labels: [], values: [], names: [] };
  let score = 0;
  for (const kw of info.keywords) {
    const n = normText(kw);
    if (n.length >= 2 && s.includes(n)) {
      hits.keywords.push(kw);
      score += 3;
    }
  }
  for (const nm of info.names) {
    const n = normText(nm);
    if (n.length >= 2 && s.includes(n)) {
      hits.names.push(nm);
      score += 2;
      break;
    }
  }
  for (const lb of info.labels) {
    const n = normText(lb);
    if (n.length >= 2 && s.includes(n)) {
      hits.labels.push(lb);
      score += 2;
    }
  }
  for (const v of info.values) {
    const n = normText(v);
    if (!n) continue;
    const matched = /^\d{1,2}$/.test(n)
      ? new RegExp(`(?<![\\dA-Za-z])${n}(?![\\dA-Za-z])`).test(s)
      : s.includes(n);
    if (matched) {
      hits.values.push(v);
      score += 2;
    }
  }
  return { score, hits };
}

const CAVEAT_PREFIX = /^(?:口径提示|口径说明|口径|风险提示|注|备注|说明)[：:]/;
const CAVEAT_CUE = /口径|仅统计|仅含|不含|未含|未计|只算|不做加减|不可比|不可直接比|风险提示|待核|预计|预估|估算|抽样|内部测算|仅供参考|不构成|偏差|假设|口径提示/;
const CLAIM_CUE = /整体|总体|核心|关键|结论|好于预期|超预期|承压|向好|稳居|领跑|主要看|表现为|总结/;
const EVIDENCE_CUE = /增长|下降|提升|下滑|高于|低于|领先|占比|贡献|集中|同比|环比|达到|超过|较|转化|构成|分布|来自|逐级|收窄|走强|承压/;

function classifySentence(sentence, i, topMatch, hasNum) {
  if (CAVEAT_PREFIX.test(sentence)) return 'caveat';
  const caveatHit = CAVEAT_CUE.test(sentence);
  if (caveatHit && (!hasNum || !topMatch)) return 'caveat';
  if (i === 0) return 'claim';
  if (!hasNum && CLAIM_CUE.test(sentence) && !topMatch) return 'claim';
  if (topMatch || hasNum || EVIDENCE_CUE.test(sentence)) return 'evidence';
  return 'background';
}

function describeElement(info, sentence, match) {
  if (!match || match.score <= 0) return '';
  const parts = [];
  const usedLabels = new Set();
  for (const v of match.hits.values.slice(0, 6)) {
    const sameLabel = info.facts.items.filter((x) => match.hits.labels.includes(x.label));
    const it = sameLabel.find((x) => x.value === v) || info.facts.items.find((x) => x.value === v);
    if (it?.label) {
      parts.push(`「${it.label}」= ${v}`);
      usedLabels.add(it.label);
    } else parts.push(`数值 ${v}`);
  }
  for (const lb of match.hits.labels) {
    if (usedLabels.has(lb) || parts.length >= 6) continue;
    parts.push(`「${lb}」`);
    usedLabels.add(lb);
  }
  if (!parts.length) parts.push(`整图 · 标题「${info.title}」`);
  return parts.slice(0, 6).join('、');
}

function hasNote(fn) {
  if (!fn || typeof fn !== 'object' || Array.isArray(fn)) return false;
  return ['note', '备注', '说明', 'remark'].some((k) => fn[k] != null && String(fn[k]).trim() !== '');
}

/**
 * 规划（纯函数，不渲染）：
 * @param {object} brief 见文件头
 * @param {{maxCharts?:number}} [opts]
 * @returns 计划对象：{ briefId, title, text, claim, charts:[…], correspondence:[…], caveats:[…], dropped:[…], warnings:[…] }
 */
export function planBrief(brief, { maxCharts = 3 } = {}) {
  if (!brief || typeof brief !== 'object') throw new Error('brief 必须是 JSON 对象');
  const datasets = Array.isArray(brief.datasets) ? brief.datasets : Array.isArray(brief.data) ? brief.data : [];
  if (!datasets.length) throw new Error('brief 至少要给 1 个数据集（datasets 数组；每项可给 dsl 或 kind+items/sides/root/nodes）');
  const cap = Math.max(1, Number(maxCharts) || 3);
  const text = Array.isArray(brief.text) ? brief.text.join('\n') : String(brief.text ?? '');
  const sentences = splitSentences(text);

  // 1) 数据集预处理（DSL、事实、意图、唯一 chartId）
  const usedIds = new Set();
  const infos = datasets.map((ds, i) => {
    const dsl = datasetToDsl(ds);
    const facts = parseDslData(dsl);
    const intent = inferIntent(ds, facts);
    let chartId = slugId(ds.id, `d${i + 1}`);
    if (usedIds.has(chartId)) chartId = `${chartId}-${i + 1}`;
    usedIds.add(chartId);
    const title = ds.title || facts.title || ds.name || `图 ${i + 1}`;
    return datasetInfo(ds, i, dsl, facts, intent, chartId, title);
  });

  // 2) 每句：匹配最佳数据集 + 判角色
  const analyses = sentences.map((sentence, i) => {
    const ranked = infos
      .map((info) => ({ info, ...matchSentence(sentence, info) }))
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score || a.info.i - b.info.i);
    const top = ranked.length ? ranked[0] : null;
    const hasNum = /\d/.test(sentence);
    const role = classifySentence(sentence, i, top, hasNum);
    return { index: i, text: sentence, role, hasNum, top, ranked };
  });

  const warnings = [];
  const claimA = analyses.find((a) => a.role === 'claim') || null;
  const caveatAs = analyses.filter((a) => a.role === 'caveat');

  // 3) 选图：证据/结论命中的数据集为候选，按权重排；权重相同按首次出现顺序
  const weight = new Map(infos.map((x) => [x.chartId, 0]));
  const firstSeen = new Map();
  const bump = (id, w, order) => {
    weight.set(id, (weight.get(id) || 0) + w);
    if (!firstSeen.has(id)) firstSeen.set(id, order);
  };
  for (const a of analyses) {
    if (!a.top) continue;
    if (a.role === 'evidence') bump(a.top.info.chartId, a.top.score, a.index);
    else if (a.role === 'claim') bump(a.top.info.chartId, 3, a.index);
  }
  for (const info of infos) {
    if (info.ds.mustShow && !(weight.get(info.chartId) > 0)) bump(info.chartId, 1, 999 + info.i);
  }

  let candidates = infos.filter((x) => (weight.get(x.chartId) || 0) > 0);
  if (!candidates.length) {
    warnings.push({
      code: 'evidence-unmapped',
      msg: '讲稿里没识别到与任何数据集匹配的关键词/标签/数值，先按数据集顺序编排；请核对讲稿与数据是否对得上（或给数据集加 keywords）',
    });
    candidates = infos.slice(0, cap);
  }

  const sortedCands = candidates.slice().sort((a, b) => {
    const wd = (weight.get(b.chartId) || 0) - (weight.get(a.chartId) || 0);
    if (wd) return wd;
    const fd = (firstSeen.get(a.chartId) ?? a.i) - (firstSeen.get(b.chartId) ?? b.i);
    if (fd) return fd;
    return a.i - b.i;
  });
  const claimChartId = claimA?.top && candidates.some((c) => c.chartId === claimA.top.info.chartId) ? claimA.top.info.chartId : null;
  const mainId = claimChartId || sortedCands[0].chartId;
  const ordered = [infos.find((x) => x.chartId === mainId), ...sortedCands.filter((x) => x.chartId !== mainId)];
  const selected = ordered.slice(0, cap);
  const selectedIds = new Set(selected.map((x) => x.chartId));

  const dropped = [];
  for (const info of infos) {
    if (selectedIds.has(info.chartId)) continue;
    const isCand = candidates.includes(info);
    dropped.push({
      chartId: info.chartId,
      title: info.title,
      reason: isCand ? `超出 maxCharts=${cap}（还有 ${candidates.length - selected.length} 张没排进来，可调大 --max-charts）` : '讲稿未提及该数据集（如仍需入图，请补一句讲稿或设 mustShow:true）',
    });
  }
  if (candidates.length > cap) {
    warnings.push({ code: 'charts-capped', msg: `匹配到 ${candidates.length} 张图，超过 maxCharts=${cap}，只编排了前 ${cap} 张（其余见 dropped）` });
  }

  // 4) 口径提示归属 + 脚注合并（缺 note 时把口径句自动并进对应图的 note；用 chartId 归属，不依赖可选 ds.id）
  const caveats = caveatAs.map((a) => ({
    index: a.index,
    text: a.text,
    matchedDatasetId: a.top?.info.ds.id ?? null,
    matchedChartId: a.top && selectedIds.has(a.top.info.chartId) ? a.top.info.chartId : null,
    mergedInto: [],
  }));

  const charts = selected.map((info, order) => {
    const { ds } = info;
    const related = caveats.filter((c) => !c.matchedChartId || c.matchedChartId === info.chartId);
    const relatedIdx = new Set(related.map((c) => c.index));
    const rawFn = ds.footnote !== undefined ? ds.footnote : brief.footnote;
    let footnote = rawFn ?? null;
    let caveatMerged = false;
    if (footnote && typeof footnote === 'object' && !Array.isArray(footnote) && related.length && !hasNote(footnote)) {
      footnote = { ...footnote, note: related.map((c) => c.text.trim().replace(/[；;。]+$/, '')).join('；') };
      caveatMerged = true;
      for (const c of caveats) if (relatedIdx.has(c.index)) c.mergedInto.push(info.chartId);
    }
    return {
      chartId: info.chartId,
      role: order === 0 ? 'main' : 'support',
      datasetId: ds.id ?? info.chartId,
      datasetIndex: info.i,
      title: info.title,
      subtitle: ds.subtitle || ds.desc || info.facts.desc || '',
      intent: info.intent,
      prefer: ds.prefer || null,
      data: info.dsl,
      shape: info.shape,
      expectText: pickExpectText(info.facts),
      footnote,
      footnoteSource: ds.footnote !== undefined ? 'dataset' : brief.footnote ? 'brief' : 'none',
      caveatMerged,
      relatedCaveatIndexes: [...relatedIdx],
      sourceSentences: analyses.filter((a) => a.role === 'evidence' && a.top?.info.chartId === info.chartId).map((a) => a.index),
      // 以下由 scripts/compose.mjs 渲染后补：templateId / family / selection / validation / warnings / files
    };
  });
  const chartById = new Map(charts.map((c) => [c.chartId, c]));

  // 5) 讲稿—图元素对应表（每句一行）
  const correspondence = analyses.map((a) => {
    const base = { index: a.index, text: a.text, role: a.role, chartId: null, chartIds: [], chartTitle: '', element: '', note: '' };
    if (a.role === 'claim') {
      const cid = a.top && selectedIds.has(a.top.info.chartId) ? a.top.info.chartId : mainId;
      const ch = chartById.get(cid);
      return { ...base, chartId: cid, chartIds: [cid], chartTitle: ch?.title || '', element: `主图结论 · 标题「${ch?.title || cid}」`, note: '结论句落到主图标题' };
    }
    if (a.role === 'caveat') {
      const c = caveats.find((x) => x.index === a.index);
      const merged = c?.mergedInto || [];
      return {
        ...base,
        role: 'caveat',
        chartId: merged[0] || null,
        chartIds: merged,
        chartTitle: merged.map((id) => chartById.get(id)?.title || id).join('、'),
        element: merged.length ? `口径脚注 · 备注（已并入 ${merged.map((id) => `「${id}」`).join('、')} 的 note）` : '口径提示（未上图，建议补进脚注 note）',
        note: merged.length ? '自动并入脚注 note' : '未合并进脚注',
      };
    }
    if (a.role === 'evidence' || a.role === 'background') {
      if (a.top) {
        const cid = a.top.info.chartId;
        if (selectedIds.has(cid)) {
          return {
            ...base,
            chartId: cid,
            chartIds: [cid],
            chartTitle: a.top.info.title,
            element: describeElement(a.top.info, a.text, a.top),
            note: a.role === 'background' ? '背景句（图上元素供核对）' : '',
          };
        }
        warnings.push({ code: 'sentence-unmapped', msg: `第 ${a.index + 1} 句指向的图「${a.top.info.title}」未入图（超出 maxCharts 或被剪掉）：${a.text}` });
        return { ...base, note: '指向的数据集未入图', element: '—' };
      }
      if (a.role === 'background') return base;
      warnings.push({ code: 'sentence-unmapped', msg: `第 ${a.index + 1} 句含数字但没匹配到数据集，未入图：${a.text}` });
      return { ...base, note: '未匹配到数据集（未入图）', element: '—' };
    }
    return base;
  });

  if (!claimA) warnings.push({ code: 'no-claim', msg: '没识别到结论句（claim），报告里不含结论摘要' });

  return {
    briefId: brief.id || 'brief',
    title: brief.title || charts[0]?.title || '多图编排',
    text,
    sentenceCount: sentences.length,
    claim: claimA ? { index: claimA.index, text: claimA.text } : null,
    charts,
    correspondence,
    caveats,
    dropped,
    warnings,
    meta: { maxCharts: cap, datasetCount: infos.length, chartCount: charts.length, layout: charts.length === 1 ? '单图足够' : `1 主图 + ${charts.length - 1} 辅图` },
  };
}

// ───────────────────────── 文本产物（对应表 markdown） ─────────────────────────

const mdEsc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();

export function correspondenceMarkdown(plan) {
  const lines = [];
  lines.push(`# 讲稿—图元素对应表｜${plan.title}`);
  lines.push('');
  const main = plan.charts.find((c) => c.role === 'main');
  lines.push(`> 讲稿 ${plan.sentenceCount} 句 → ${plan.charts.length} 张图（${plan.charts.map((c) => `${CHART_ROLE_ZH[c.role]}「${c.title}」${c.templateId ? ` · ${c.templateId}` : ''}`).join('；')}）`);
  if (plan.claim) lines.push(`> 结论句：${plan.claim.text}`);
  lines.push('');
  lines.push('| # | 讲稿原句 | 角色 | 对应图 | 图上元素 |');
  lines.push('|---|---|---|---|---|');
  for (const row of plan.correspondence) {
    let chartCell = '—';
    if (row.chartId) {
      const ids = row.chartIds?.length ? row.chartIds : [row.chartId];
      chartCell = ids.map((id) => {
        const ch = plan.charts.find((c) => c.chartId === id);
        return `${CHART_ROLE_ZH[ch?.role] || ''} \`${id}\` · ${mdEsc(ch?.title || '')}`;
      }).join(' / ');
    } else if (row.role === 'caveat') chartCell = '口径脚注';
    lines.push(`| ${row.index + 1} | ${mdEsc(row.text)} | ${ROLE_ZH[row.role] || row.role} | ${chartCell} | ${mdEsc(row.element || '—')} |`);
  }
  lines.push('');
  if (plan.charts.length) {
    lines.push('## 图清单');
    lines.push('');
    for (const c of plan.charts) {
      lines.push(`- **${CHART_ROLE_ZH[c.role]} \`${c.chartId}\`**：${c.title}（意图 \`${c.intent}\`${c.templateId ? ` → 模板 \`${c.templateId}\`` : ''}）`);
    }
    lines.push('');
  }
  if (plan.caveats.length) {
    lines.push('## 口径提示');
    lines.push('');
    for (const c of plan.caveats) lines.push(`- 第 ${c.index + 1} 句：${c.text}${c.mergedInto.length ? `（已并入 ${c.mergedInto.map((id) => `\`${id}\``).join('、')} 的脚注 note）` : ''}`);
    lines.push('');
  }
  if (plan.dropped.length) {
    lines.push('## 未入图的数据集');
    lines.push('');
    for (const d of plan.dropped) lines.push(`- \`${d.chartId}\` ${d.title}：${d.reason}`);
    lines.push('');
  }
  if (plan.warnings.length) {
    lines.push('## 告警');
    lines.push('');
    for (const w of plan.warnings) lines.push(`- \`${w.code}\` ${w.msg}`);
    lines.push('');
  }
  return lines.join('\n');
}
