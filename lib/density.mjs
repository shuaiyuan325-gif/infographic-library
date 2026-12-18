// 信息密度前置检查（渲染前提醒，不拦截出图）
// 按家族检查条目数量、单条标题/说明长度与总字数，避免文字塞爆画布。
import { parseDslData } from './compose.mjs';

export const DENSITY_BUDGETS = {
  list: { maxItems: 6, maxLabel: 12, maxDesc: 24, maxTotalChars: 180 },
  compare: { maxItems: 10, maxPerSide: 5, maxLabel: 12, maxDesc: 24, maxTotalChars: 220 },
  quadrant: { maxItems: 4, maxLabel: 12, maxDesc: 24, maxTotalChars: 140 },
  sequence: { maxItems: 7, maxLabel: 12, maxDesc: 24, maxTotalChars: 200 },
  hierarchy: { maxItems: 15, maxLabel: 12, maxDesc: 24, maxTotalChars: 240 },
  relation: { maxItems: 8, maxLabel: 12, maxDesc: 20, maxTotalChars: 160 },
  chart: { maxItems: 10, maxLabel: 12, maxDesc: 20, maxTotalChars: 160 },
};

const charLen = (s) => [...String(s ?? '').trim()].length;

/**
 * 纯函数：检查一条用例的文字密度是否超出单图推荐上限。
 * @param {{family?:string, intent?:string, dataBlock?:string, shape?:object}} p
 * @returns {{ok:boolean, budget:object, stats:object, warnings:Array<{code:string, msg:string, detail?:object}>}}
 */
export function checkDensity({ family = 'list', intent = '', dataBlock = '', shape = {} } = {}) {
  const budget = DENSITY_BUDGETS[family] || DENSITY_BUDGETS.list;
  const facts = parseDslData(dataBlock || '');

  // 条目数：compare 按单侧最大行数与总叶节点计；其余按有效条目计
  const leafItems = facts.items.filter((it) => it.label || it.desc || it.value);
  let itemCount = facts.topItems.length || leafItems.length;
  let maxSideCount = 0;
  if (family === 'compare' && shape.twoSides && facts.topItems.length === 2) {
    maxSideCount = Math.max(
      (facts.topItems[0]?.children || []).length,
      (facts.topItems[1]?.children || []).length,
    );
    itemCount = (facts.topItems[0]?.children || []).length + (facts.topItems[1]?.children || []).length;
  } else if (family === 'hierarchy') {
    itemCount = leafItems.length;
  }

  let maxLabel = 0;
  let maxDesc = 0;
  let totalChars = charLen(facts.title) + charLen(facts.desc);
  for (const it of leafItems) {
    const ll = charLen(it.label);
    const dl = charLen(it.desc);
    const vl = charLen(it.value);
    if (ll > maxLabel) maxLabel = ll;
    if (dl > maxDesc) maxDesc = dl;
    totalChars += ll + dl + vl;
  }

  const reasons = [];
  if (budget.maxPerSide && maxSideCount > budget.maxPerSide) {
    reasons.push(`单侧条目 ${maxSideCount} 行（建议 ≤ ${budget.maxPerSide} 行）`);
  } else if (itemCount > budget.maxItems) {
    reasons.push(`条目数 ${itemCount} 条（${family} 族建议 ≤ ${budget.maxItems} 条）`);
  }
  if (maxLabel > budget.maxLabel) {
    reasons.push(`最长条目标题 ${maxLabel} 字（建议 ≤ ${budget.maxLabel} 字）`);
  }
  if (maxDesc > budget.maxDesc) {
    reasons.push(`最长条目说明 ${maxDesc} 字（建议 ≤ ${budget.maxDesc} 字）`);
  }
  if (totalChars > budget.maxTotalChars) {
    reasons.push(`全图正文共 ${totalChars} 字（建议 ≤ ${budget.maxTotalChars} 字）`);
  }

  const warnings = reasons.length
    ? [
        {
          code: 'density-high',
          msg: `信息密度偏高（${reasons.join('；')}）—— 建议精简条目说明，或改用 scripts/ig.mjs compose 拆成多张图`,
          detail: { family, intent, itemCount, maxSideCount, maxLabel, maxDesc, totalChars },
        },
      ]
    : [];

  return {
    ok: warnings.length === 0,
    budget,
    stats: { itemCount, maxSideCount, maxLabel, maxDesc, totalChars },
    warnings,
  };
}
