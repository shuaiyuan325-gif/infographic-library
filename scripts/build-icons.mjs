// 重建 lib/icons.json：内置 Lucide 图标库（ISC，离线可用）+ 业务词别名（lib/icon-aliases.json）
// 用法：node scripts/build-icons.mjs [--offline]
//   - 默认从 npm registry 拉 lucide-static 的 tarball（8MB，约 3s，不落 node_modules）
//   - --offline：用 ./lib/icons.json 里已有的 icons 只重算别名校验（无网络时）
// 产物：lib/icons.json  { _meta, aliases:{业务词:图标名}, icons:{图标名:'<svg …>'} }
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'fflate';

export const LUCIDE_VERSION = '1.92.0';
const LUCIDE_TARBALL = `https://registry.npmjs.org/lucide-static/-/lucide-static-${LUCIDE_VERSION}.tgz`;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS_PATH = join(ROOT, 'lib/icons.json');
const ALIASES_PATH = join(ROOT, 'lib/icon-aliases.json');

/** 极简 tar 读取：只取 package/icons/*.svg 的文本（npm tarball 为 ustar，无 pax 长文件名） */
export function untarIcons(tar) {
  const buf = Buffer.from(tar.buffer, tar.byteOffset, tar.byteLength);
  const out = {};
  let off = 0;
  let pendingPath = null;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    let name = h.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    if (!name) break; // 连续两个空块 = 结束
    const size = parseInt(h.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8) || 0;
    const type = String.fromCharCode(h[156]);
    const prefix = h.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    if (prefix) name = `${prefix}/${name}`;
    const dataStart = off + 512;
    if (type === 'x' || type === 'g') {
      // pax 扩展头：取 path=...
      const pax = buf.subarray(dataStart, dataStart + size).toString('utf8');
      const m = pax.match(/\d+ path=([^\n]+)\n/);
      if (m) pendingPath = m[1];
    } else if (type === '0' || type === '\0') {
      const full = pendingPath || name;
      pendingPath = null;
      const m = full.match(/^package\/icons\/([^/]+)\.svg$/);
      if (m) out[m[1]] = buf.subarray(dataStart, dataStart + size).toString('utf8');
    } else {
      pendingPath = null;
    }
    off = dataStart + Math.ceil(size / 512) * 512;
  }
  return out;
}

/** Lucide SVG → 单行内联 SVG（去 width/height/class，统一 currentColor 描边，由 <use> 的 color 着色） */
export function normalizeLucideSvg(raw) {
  const svgOpen = raw.match(/<svg\b[^>]*>/i);
  const innerMatch = raw.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/i);
  if (!svgOpen || !innerMatch) return null;
  const vb = (svgOpen[0].match(/viewBox="([^"]+)"/) || [])[1] || '0 0 24 24';
  const inner = innerMatch[1]
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\sclass="[^"]*"/g, '')
    .replace(/\sxmlns(?::\w+)?="[^"]*"/g, '')
    .replace(/\r?\n\s*/g, '')
    .replace(/>\s+</g, '><')
    .trim();
  if (!inner) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

async function fetchLucideIcons() {
  const res = await fetch(LUCIDE_TARBALL);
  if (!res.ok) throw new Error(`下载 lucide-static 失败：HTTP ${res.status}（${LUCIDE_TARBALL}）`);
  const gz = new Uint8Array(await res.arrayBuffer());
  return untarIcons(gunzipSync(gz));
}

/** 读别名表并检查重复键（JSON.parse 会静默后覆盖前） */
export function loadAliases(text, warn = console.warn) {
  const seen = new Map();
  const raw = JSON.parse(text);
  const dupWarn = [];
  // 粗扫顶层键抓重复
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*"([^"_][^"]*)"\s*:/);
    if (!m) continue;
    const k = m[1];
    if (seen.has(k)) dupWarn.push(k);
    seen.set(k, true);
  }
  const aliases = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('_')) continue;
    if (typeof v !== 'string') throw new Error(`别名 ${k} 的值必须是图标名字符串`);
    aliases[k] = v.trim().toLowerCase();
  }
  if (dupWarn.length) warn(`⚠ 别名重复键（后者覆盖前者）：${[...new Set(dupWarn)].join('、')}`);
  return aliases;
}

async function main() {
  const offline = process.argv.includes('--offline');
  const prev = existsSync(ICONS_PATH) ? JSON.parse(readFileSync(ICONS_PATH, 'utf8')) : null;
  let icons;
  if (offline) {
    if (!prev) throw new Error('--offline 需要已存在的 lib/icons.json');
    icons = prev.icons;
    console.log(`离线模式：沿用已有 ${Object.keys(icons).length} 个图标`);
  } else {
    const raw = await fetchLucideIcons();
    icons = {};
    for (const [name, svg] of Object.entries(raw)) {
      const n = normalizeLucideSvg(svg);
      if (n) icons[name] = n;
    }
    console.log(`Lucide ${LUCIDE_VERSION}：${Object.keys(icons).length} 个图标`);
  }

  const aliases = loadAliases(readFileSync(ALIASES_PATH, 'utf8'));
  const bad = Object.entries(aliases).filter(([, v]) => !icons[v]);
  if (bad.length) {
    console.error(`✗ 别名指向不存在的图标（${bad.length} 个）：`);
    for (const [k, v] of bad) console.error(`  "${k}": "${v}"`);
    process.exit(1);
  }
  // 别名键不能和直连图标名冲突：直接被 Lucide 收录的名字以原图标为准，别名让位（避免 timeline 被改指 history）
  const shadowed = Object.keys(aliases).filter((k) => icons[k]);
  if (shadowed.length) {
    console.log(`⚠ 这些别名与 Lucide 原名同名，直接用原图标、忽略别名：${shadowed.join('、')}`);
    for (const k of shadowed) delete aliases[k];
  }

  const out = {
    _meta: {
      source: `lucide-static@${LUCIDE_VERSION}`,
      license: 'ISC (Lucide Icons and Contributors)',
      note: '直接写 Lucide 名（如 star / trending-up）可命中 icons；中文或业务同义词查 aliases。不要手改本文件，改 lib/icon-aliases.json 后 npm run build-icons。',
      iconCount: Object.keys(icons).length,
      aliasCount: Object.keys(aliases).length,
      builtAt: new Date().toISOString().slice(0, 10),
    },
    aliases,
    icons,
  };
  writeFileSync(ICONS_PATH, JSON.stringify(out), 'utf8');
  const mb = (readFileSync(ICONS_PATH).length / 1024 / 1024).toFixed(2);
  console.log(`写入 lib/icons.json：${out._meta.iconCount} 图标 + ${out._meta.aliasCount} 别名，${mb} MB`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('build-icons.mjs')) {
  await main();
}
