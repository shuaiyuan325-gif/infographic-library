// 选型规则：意图 → 家族 → 硬否决 → 族内优先级打分 → Top1 + 2 备选 + 理由
// 规则表刻意保持简单（可读、可改、可解释）；每条否决都写明原因，方便回溯和调权。
// 用户否决日志聚合出的权重（lib/weights.json，由 scripts/veto-log.mjs apply 生成）在打分最后叠加：
// 扣分/加分只改变排序，不改 VETO / PREF_* 表；为空时行为与原来完全一致。
import { loadWeights, weightFor } from './veto-log.mjs';

export const FAMILY_OF_INTENT = {
  compare: 'compare',
  trend: 'chart',
  composition: 'chart',
  distribution: 'chart',
  ranking: 'chart',
  steps: 'sequence',
  process: 'sequence',
  timeline: 'sequence',
  conversion: 'sequence',
  hierarchy: 'hierarchy',
  relation: 'relation',
  quadrant: 'compare',
  list: 'list',
};

// 有些意图要锁定到「族里的某个结构」：
// 四象限模板挂在 compare 族（compare-quadrant-*），quadrant-* 那 3 个已弃用
export const STRUCTURE_OF_INTENT = {
  quadrant: 'quadrant',
};

// 硬否决：返回 null = 放行；返回字符串 = 否决原因（放进输出，给用户看"为什么没选它"）
// shape 字段约定：
//   n 项数 / mustShowValue 必须显示数值 / twoSides 双侧 / quadrant 四象限 / relations 有连线
//   timePoints 时间点数 / negative 有负值 / words 词频 / incremental 逐项增减 / noIcon 无需图标
export const VETO = [
  {
    id: 'deprecated',
    label: '已弃用',
    test: (t) => t.deprecated,
    reason: () => '模板已弃用，用 compare-quadrant-* 替代',
  },
  {
    id: 'no-value-slot',
    label: '不显示数值',
    test: () => true,
    reason: (t, s) => (s.mustShowValue && !t.supportsValue ? '条目组件不渲染 value，数字会静默丢失' : null),
  },
  {
    id: 'pie-too-many',
    label: '饼图类目上限',
    test: (t) => t.structure === 'chart-pie',
    reason: (t, s) =>
      s.n > 7 ? `饼图/环图 ${s.n} 类 > 7，扇区无法比较大小` : s.negative ? '饼图不能表达负值' : null,
  },
  {
    id: 'compare-binary-sides',
    label: '双侧约束',
    test: (t) => /^compare-binary/.test(t.structure) || t.structure === 'compare-hierarchy-left-right',
    reason: (t, s) => (s.twoSides ? null : '该模板要求恰好 2 个根节点（双侧对比），当前不是'),
  },
  {
    id: 'quadrant-4',
    label: '四象限约束',
    test: (t) => t.structure === 'quadrant',
    reason: (t, s) => (s.quadrant && s.n === 4 ? null : '四象限必须 2×2、恰好 4 项'),
  },
  {
    id: 'relation-edges',
    label: '需连线数据',
    test: (t) => /^relation-/.test(t.structure) || t.structure === 'sequence-interaction',
    reason: (t, s) => (s.relations ? null : '该模板需要节点之间的连线（relations），当前只有并列项'),
  },
  {
    id: 'line-points',
    label: '折线点数下限',
    test: (t) => t.structure === 'chart-line',
    reason: (t, s) => (s.timePoints >= 4 ? null : `折线至少 4 个时间点（当前 ${s.timePoints ?? 0} 个）`),
  },
  {
    id: 'wordcloud',
    label: '需词频',
    test: (t) => t.structure === 'chart-wordcloud',
    reason: (t, s) => (s.words ? null : '词云需要词频数据'),
  },
  {
    id: 'waterfall',
    label: '需逐项增减',
    test: (t) => t.structure === 'list-waterfall',
    reason: (t, s) => (s.incremental ? null : '瀑布图需要逐项增减的累计过程'),
  },
];

// 族内优先级（经验表；命中则 100 起、按序每级 −10）
export const PREF_BASE = {
  compare: [
    'compare-binary-horizontal-badge-card-arrow',
    'compare-binary-horizontal-badge-card-vs',
    'compare-binary-horizontal-simple-fold',
    'compare-binary-horizontal-simple-arrow',
  ],
  chart: [
    'chart-line-plain-text', 'chart-column-simple', 'chart-bar-plain-text',
    'chart-pie-donut-compact-card', 'chart-pie-compact-card', 'chart-pie-donut-plain-text',
  ],
  sequence: [
    'sequence-funnel-simple', 'sequence-ascending-steps',
    'sequence-roadmap-vertical-simple', 'sequence-timeline-simple',
  ],
  hierarchy: [
    'hierarchy-tree-curved-line-rounded-rect-node',
    'hierarchy-mindmap-level-gradient-compact-card',
    'hierarchy-structure',
  ],
  relation: [
    'relation-dagre-flow-tb-badge-card',
    'relation-dagre-flow-lr-badge-card',
    'relation-dagre-flow-tb-simple-circle-node',
  ],
  quadrant: [
    'compare-quadrant-quarter-simple-card',
    'compare-quadrant-quarter-circular',
    'compare-quadrant-simple-illus',
  ],
  list: [
    'list-row-horizontal-icon-arrow',
    'list-grid-badge-card',
    'list-column-simple-vertical-arrow',
  ],
};

// 必须显示数值时，按「带 value 槽位的模板」重排优先级（只列 supportsValue=true 的，否则白占优先级）
export const PREF_VALUE = {
  sequence: [
    'sequence-stairs-front-compact-card', 'sequence-steps-badge-card',
    'sequence-roadmap-vertical-badge-card', 'sequence-snake-steps-compact-card',
  ],
  hierarchy: [
    'hierarchy-tree-curved-line-compact-card',
    'hierarchy-tree-tech-style-compact-card',
    'hierarchy-tree-curved-line-badge-card',
  ],
  list: ['list-grid-badge-card', 'list-grid-compact-card', 'list-waterfall-badge-card', 'list-row-circular-progress', 'list-pyramid-badge-card'],
  compare: [
    'compare-binary-horizontal-badge-card-arrow',
    'compare-binary-horizontal-badge-card-vs',
    'compare-binary-horizontal-compact-card-arrow',
  ],
};

// 意图 → 族内首选模板（结构要对得上意图，否则「时间线」会被选成普通上行步骤、「构成」会被柱图抢走）
export const PREF_INTENT = {
  composition: [
    'chart-pie-donut-compact-card', 'chart-pie-compact-card',
    'chart-pie-donut-plain-text', 'chart-pie-plain-text',
  ],
  timeline: [
    'sequence-timeline-simple', 'sequence-timeline-rounded-rect-node',
    'sequence-timeline-plain-text', 'sequence-timeline-done-list',
  ],
  steps: [
    'sequence-steps-simple', 'sequence-ascending-steps',
    'sequence-ascending-stairs-3d-simple', 'sequence-stairs-front-simple',
  ],
  process: [
    'sequence-snake-steps-simple', 'sequence-horizontal-zigzag-simple',
    'sequence-steps-simple', 'sequence-roadmap-vertical-simple',
  ],
};

// 数据形态附加偏好：逐项增减（瀑布）优先瀑布模板；词频优先词云
export const PREF_SHAPE = {
  incremental: ['list-waterfall-badge-card', 'list-waterfall-compact-card'],
  words: ['chart-wordcloud'],
};

// 非双侧的 compare（SWOT / 多根层级行）：不能选 binary，优先 compare-swot
export const PREF_MULTI = {
  compare: ['compare-swot', 'compare-hierarchy-row-letter-card-compact-card', 'compare-hierarchy-row-letter-card-rounded-rect-node'],
};

export function prefFor(family, shape = {}, intent = '') {
  if (intent === 'quadrant') return PREF_BASE.quadrant;
  let base = (shape.mustShowValue && PREF_VALUE[family]) || PREF_BASE[family] || [];
  // SWOT 等多根对比（非 twoSides、非 quadrant）：换用多根偏好表
  if (family === 'compare' && !shape.twoSides && !shape.quadrant) base = PREF_MULTI.compare;
  const extra = [];
  if (shape.incremental && PREF_SHAPE.incremental) extra.push(...PREF_SHAPE.incremental);
  if (shape.words && PREF_SHAPE.words) extra.push(...PREF_SHAPE.words);
  if (PREF_INTENT[intent]) extra.push(...PREF_INTENT[intent]);
  return extra.length ? [...new Set([...extra, ...base])] : base;
}

const ORIENT_WANT = { landscape: 'lr', portrait: 'tb' };

export function vetoOf(t, shape = {}) {
  for (const v of VETO) {
    if (!v.test(t)) continue;
    const r = v.reason(t, shape);
    if (r) return { id: v.id, label: v.label, reason: r };
  }
  return null;
}

/**
 * @param {{intent:string, shape?:object, prefer?:'landscape'|'portrait'}} input
 * @param {{templates:Array}} catalog
 * @param {{weights?:object, weightsPath?:string}} [opts]
 */
export function selectTemplate(input, catalog, opts = {}) {
  const shape = input.shape || {};
  const family = FAMILY_OF_INTENT[input.intent];
  if (!family) throw new Error(`未知意图 ${input.intent}（可用：${Object.keys(FAMILY_OF_INTENT).join(', ')}）`);
  const structureOnly = STRUCTURE_OF_INTENT[input.intent];
  const pool = catalog.templates.filter(
    (t) => t.family === family && (!structureOnly || t.structure === structureOnly),
  );

  const vetoed = [];
  const scored = [];
  const applied = [];
  const pref = prefFor(family, shape, input.intent);
  const weights = opts.weights || loadWeights(opts.weightsPath);

  for (const t of pool) {
    const veto = vetoOf(t, shape);
    if (veto) { vetoed.push({ id: t.id, ...veto }); continue; }
    let score = 0;
    let why = [];
    const idx = pref.indexOf(t.id);
    if (idx >= 0) { score += 100 - idx * 10; why.push(`优先级 ${idx + 1}/${pref.length}`); }
    if (input.prefer && t.orient === ORIENT_WANT[input.prefer]) { score += 8; why.push(`方向符合 ${input.prefer}`); }
    if (t.hasIcon && shape.noIcon) { score -= 6; why.push('依赖图标但场景不需要'); }
    if (/\b(simple|plain-text)\b/.test(t.id)) { score += 3; why.push('纯文本版更轻'); }
    const w = weightFor(t.id, weights, input.intent);
    if (w) {
      score += w;
      why.push(w > 0 ? `否决日志加分 +${w}` : `否决日志扣分 ${w}`);
      applied.push({ id: t.id, delta: w });
    }
    scored.push({ t, score, why });
  }
  scored.sort((a, b) => b.score - a.score || a.t.id.localeCompare(b.t.id));

  const [top, ...rest] = scored;
  return {
    intent: input.intent,
    family,
    poolSize: pool.length,
    vetoedCount: vetoed.length,
    vetoed,
    weights: applied.length ? applied : null,
    chosen: top ? { id: top.t.id, structure: top.t.structure, dataKeys: top.t.dataKeys, itemTypes: top.t.itemTypes, supportsValue: top.t.supportsValue, orient: top.t.orient, score: top.score, why: top.why } : null,
    alternatives: rest.slice(0, 2).map((x) => ({ id: x.t.id, structure: x.t.structure, score: x.score })),
  };
}
