// 重建模板目录：从 @antv/infographic 注册表抽取 276 条 → lib/catalog.json + out/catalog.html（检索页）
import { getTemplates, getTemplate } from '../node_modules/@antv/infographic/esm/templates/index.js';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { FAMILY_META, buildCatalogHtml } from '../lib/catalog-page.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'out');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

const DATA_KEY = { chart: 'values', compare: 'compares', list: 'lists', quadrant: 'compares', sequence: 'sequences' };
function dataKeyOf(family, structure) {
  if (family === 'hierarchy') return structure === 'hierarchy-structure' ? 'items' : 'root';
  if (family === 'relation') return 'nodes';
  return DATA_KEY[family] || 'items';
}
function orientOf(structure, name) {
  const s = (structure?.rankdir || '').toLowerCase();
  if (s === 'lr' || s === 'rl') return 'lr';
  if (s === 'tb' || s === 'bt') return 'tb';
  if (/left-right|lr/.test(name) || /horizontal/.test(name)) return 'lr';
  if (/vertical|roadmap-vertical/.test(name)) return 'tb';
  return '';
}
// 条目组件是否真的渲染 value（按 items 组件源码实测）
const VALUE_ITEMS = new Set(['badge-card', 'compact-card', 'circular-progress', 'icon-badge', 'progress-card']);

const rows = getTemplates().map((name) => {
  const t = getTemplate(name) || {};
  const d = t.design || {};
  const st = d.structure;
  const structure = typeof st === 'string' ? st : (st && st.type) || '';
  const family = name.split('-')[0];
  const items = Array.isArray(d.items)
    ? d.items.map((i) => (typeof i === 'string' ? i : i && i.type)).filter(Boolean)
    : d.item ? [typeof d.item === 'string' ? d.item : d.item.type] : [];
  const dataKeys = [dataKeyOf(family, structure)];
  if (/relation|interaction/.test(structure)) dataKeys.push('relations');
  return {
    id: name,
    family,
    familyZh: FAMILY_META[family]?.zh || family,
    structure,
    dataKey: dataKeys[0],
    dataKeys,
    itemTypes: items,
    orient: orientOf(st, name),
    hasIcon: items.some((x) => /badge-card|compact-card|capsule|icon/.test(x)),
    supportsValue: family === 'chart' ? true : items.some((x) => VALUE_ITEMS.has(x)),
    deprecated: name.startsWith('quadrant-'),
    palette: t.themeConfig?.palette || null,
  };
});

const byFamily = {};
for (const r of rows) {
  byFamily[r.family] ||= { count: 0, structures: new Set() };
  byFamily[r.family].count++;
  byFamily[r.family].structures.add(r.structure);
}
const families = Object.keys(byFamily).sort().map((f) => ({
  family: f,
  zh: FAMILY_META[f]?.zh,
  count: byFamily[f].count,
  structures: [...byFamily[f].structures].sort(),
  dataKey: DATA_KEY[f] || (f === 'hierarchy' ? 'root | items' : f === 'relation' ? 'nodes' : 'items'),
}));

const catalog = {
  source: '@antv/infographic 0.2.20 (MIT)',
  generatedAt: new Date().toISOString(),
  total: rows.length,
  families,
  templates: rows,
};
writeFileSync(join(root, 'lib/catalog.json'), JSON.stringify(catalog, null, 2));

// 检索页：test/cases.json 的 expect.chosen 作为「参考用例」；只链接 out/ 下实际存在的 case 页
let cases = [];
try {
  cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
} catch {
  cases = [];
}
const existingCases = new Set(cases.filter((c) => existsSync(join(outDir, `case-${c.id}.html`))).map((c) => c.id));
const nav = [
  { href: 'palettes.html', label: '配色库（13 套）' },
  { href: 'cases.html', label: '回归报告（30 条）' },
  { href: 'compose-promo-review/index.html', label: '多图编排示例' },
  { href: 'case-A.html', label: '样例用例 A' },
].filter((n) => existsSync(join(outDir, n.href)));
const html = buildCatalogHtml({ catalog, cases, existingCases, nav });
const htmlFile = join(outDir, 'catalog.html');
writeFileSync(htmlFile, html);
console.log(
  'catalog rebuilt:',
  rows.length,
  'templates,',
  families.length,
  'families → lib/catalog.json + out/catalog.html（',
  Math.round(html.length / 1024),
  'KB，参考用例链接',
  existingCases.size,
  '个）',
);
