#!/usr/bin/env node
// 图标查询 CLI：找关键词 / 验证关键词命中 / 看图标库概况
// 用法：
//   node scripts/icon.mjs lookup <关键词...>        解析到哪个 Lucide 图标（含 via：alias/direct），未收录会提示
//   node scripts/icon.mjs search <词> [--limit 30]  按名称/别名搜候选图标
//   node scripts/icon.mjs stats                     图标库与别名表概况
import { resolveIcon, searchIcons, loadIconDb } from '../lib/icons.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const rest = args.slice(1).filter((a, i) => !a.startsWith('--') && !['--limit'].includes(args[i]));

if (cmd === 'lookup') {
  if (!rest.length) { console.error('用法：node scripts/icon.mjs lookup <关键词...>'); process.exit(1); }
  let miss = 0;
  for (const kw of rest) {
    const hit = resolveIcon(kw);
    if (hit) console.log(`✓ ${kw} → ${hit.name}（${hit.via === 'alias' ? '别名' : 'Lucide 原名'}）`);
    else { miss++; console.log(`✗ ${kw} → 未收录（渲染会用虚线占位并报 icon-miss；可加进 lib/icon-aliases.json 后 npm run build-icons）`); }
  }
  if (miss) process.exitCode = 1;
} else if (cmd === 'search') {
  const q = rest.join(' ');
  if (!q) { console.error('用法：node scripts/icon.mjs search <词> [--limit 30]'); process.exit(1); }
  const limit = Number(flag('limit', 30)) || 30;
  const hits = searchIcons(q, limit);
  if (!hits.length) console.log(`没有匹配「${q}」的图标或别名（图标名为英文小写，如 trending-up / coins / calendar）`);
  for (const h of hits) console.log(`${h.via === 'alias' ? '别名' : '直连'}  ${h.name}${h.via === 'alias' ? `  ← ${h.query}` : ''}`);
} else if (cmd === 'stats') {
  const db = loadIconDb();
  console.log(JSON.stringify({ meta: db.meta, direct: Object.keys(db.icons).length, aliases: Object.keys(db.aliases).length }, null, 2));
} else {
  console.error('用法：node scripts/icon.mjs lookup <关键词...> | search <词> [--limit 30] | stats');
  process.exit(1);
}
