// 图标层：本地内联 Lucide 图标（lib/icons.json）+ 中文/业务词别名（lib/icon-aliases.json 构建进 icons.json）
// 注册为引擎的「自定义资源加载器」：DSL 里 `icon 关键词` 不再走远程检索（www.weavefox.cn），语义可控、离线可用；
// 未收录的关键词用虚线占位图标并记入报告（校验层会报 icon-miss），不会静默联网。
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerResourceLoader, loadSVGResource } from '@antv/infographic';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ICONS_PATH = join(HERE, 'icons.json');

const PLACEHOLDER_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<circle cx="12" cy="12" r="9" stroke-dasharray="4 4"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/></svg>';

const PLACEHOLDER_ILLUS =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
  '<rect x="6" y="6" width="188" height="108" rx="10" stroke-dasharray="8 8"/><path d="M30 92l34-38 26 28 22-18 46 28"/><circle cx="140" cy="36" r="9"/></svg>';

let DB = null;
let installed = false;
const report = { used: new Map(), misses: new Map() };

export function loadIconDb() {
  if (!DB) {
    const raw = JSON.parse(readFileSync(ICONS_PATH, 'utf8'));
    const aliasIndex = new Map();
    for (const [k, v] of Object.entries(raw.aliases || {})) aliasIndex.set(k.toLowerCase(), v);
    DB = { meta: raw._meta || {}, icons: raw.icons || {}, aliases: raw.aliases || {}, aliasIndex };
  }
  return DB;
}

export function resetIconReport() {
  report.used.clear();
  report.misses.clear();
}

/** 汇总本次渲染的图标使用情况：{used:[{keyword,name,via,count}], misses:[{keyword,scene,count}]} */
export function getIconReport() {
  return {
    used: [...report.used.entries()].map(([k, v]) => ({ keyword: v.keyword, name: k, via: v.via, count: v.count })),
    misses: [...report.misses.values()].map((v) => ({ keyword: v.keyword, scene: v.scene, count: v.count })),
  };
}

/**
 * 关键词 → 图标。顺序：① 别名表（中文/业务同义词，忽略大小写）② 直接当 Lucide 名（支持 "lucide:star" 前缀）
 * @returns {{keyword:string,name:string,svg:string,via:'alias'|'direct'}|null}
 */
export function resolveIcon(keyword) {
  const db = loadIconDb();
  const raw = String(keyword ?? '').trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!raw) return null;
  const explicit = raw.toLowerCase().startsWith('lucide:');
  const norm = (s) => s.toLowerCase().replace(/[\s_]+/g, '-');
  if (!explicit) {
    const alias = db.aliasIndex.get(raw.toLowerCase()) || db.aliasIndex.get(norm(raw)) || db.aliasIndex.get(raw.replace(/\s+/g, '').toLowerCase());
    if (alias && db.icons[alias]) return { keyword: raw, name: alias, svg: db.icons[alias], via: 'alias' };
  }
  const direct = norm(explicit ? raw.slice(7) : raw);
  if (db.icons[direct]) return { keyword: raw, name: direct, svg: db.icons[direct], via: 'direct' };
  return null;
}

/** 关键词搜图标（给 Agent 找词用）：匹配 Lucide 名，或别名键/别名指向 */
export function searchIcons(query, limit = 20) {
  const db = loadIconDb();
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const out = [];
  const seen = new Set();
  for (const [k, v] of db.aliasIndex.entries()) {
    if (k.includes(q) || v.includes(q)) {
      const name = v;
      if (!seen.has(name)) { seen.add(name); out.push({ query: k, name, via: 'alias' }); }
    }
  }
  for (const name of Object.keys(db.icons)) {
    if (name.includes(q) && !seen.has(name)) { seen.add(name); out.push({ query: name, name, via: 'direct' }); }
  }
  return out.slice(0, limit);
}

function recordHit(hit) {
  const cur = report.used.get(hit.name);
  if (cur) cur.count++;
  else report.used.set(hit.name, { keyword: hit.keyword, via: hit.via, count: 1 });
}
function recordMiss(keyword, scene) {
  const key = scene === 'illus' ? `${keyword}@illus` : keyword;
  const cur = report.misses.get(key);
  if (cur) cur.count++;
  else report.misses.set(key, { keyword: keyword || '(空)', scene, count: 1 });
}

/** 注册本地图标加载器（幂等）。引擎的 custom 资源只会走这里，不再默认远程检索。 */
export function installIconLoader() {
  if (installed) return;
  installed = true;
  registerResourceLoader(async (cfg) => {
    try {
      const scene = cfg?.scene || 'icon';
      let kw = cfg?.data;
      if (kw && typeof kw === 'object') kw = kw.keyword ?? kw.data ?? '';
      kw = kw == null ? '' : String(kw);
      if (scene === 'illus') {
        recordMiss(kw, 'illus');
        return loadSVGResource(PLACEHOLDER_ILLUS);
      }
      const hit = resolveIcon(kw);
      if (hit) {
        recordHit(hit);
        return loadSVGResource(hit.svg) || loadSVGResource(PLACEHOLDER_ICON);
      }
      recordMiss(kw, scene);
      return loadSVGResource(PLACEHOLDER_ICON);
    } catch {
      // 绝不能抛错/返回 null：引擎在资源为空时会回退到远程检索
      return loadSVGResource(PLACEHOLDER_ICON);
    }
  });
}

export { PLACEHOLDER_ICON, PLACEHOLDER_ILLUS };
