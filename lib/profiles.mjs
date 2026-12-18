// 场景配置包（profiles/*.json）：打包配色、字体、脚注与 PPTX 版心设置，切换场景不用反复覆盖 style.json
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveStyle, customStyle } from './palettes.mjs';

export const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PROFILES_DIR = join(SKILL_ROOT, 'profiles');

export function listProfiles(dir = PROFILES_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const id = basename(f, '.json');
      const data = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      return { id, ...data, file: join(dir, f) };
    });
}

export function loadProfile(name, dir = PROFILES_DIR) {
  if (!name) return null;
  const clean = String(name).replace(/\.json$/i, '');
  const file = existsSync(name) ? name : join(dir, `${clean}.json`);
  if (!existsSync(file)) {
    const avail = listProfiles(dir).map((p) => p.id).join(', ');
    throw new Error(`找不到场景配置「${name}」（可用：${avail || '无'}）`);
  }
  const data = JSON.parse(readFileSync(file, 'utf8'));
  return { id: basename(file, '.json'), ...data, file };
}

/** 用场景配置解析渲染风格（不改写全局 style.json） */
export function resolveProfileStyle(profile, { stylePath } = {}) {
  let st;
  if (profile.paletteMode === 'custom' && profile.custom) {
    const base = resolveStyle({ stylePath });
    st = {
      ...base,
      ...customStyle(profile.custom),
    };
  } else {
    st = resolveStyle({ stylePath, paletteId: profile.paletteId || null });
  }
  if (profile.footnote && typeof profile.footnote === 'object') {
    st.footnote = {
      ...(st.footnote || {}),
      ...profile.footnote,
      labels: { ...(st.footnote?.labels || {}), ...(profile.footnote.labels || {}) },
    };
  }
  if (profile.fontFamily) {
    st.fontFamily = profile.fontFamily;
    if (profile.fontFile) st.fontFile = profile.fontFile;
    if (profile.fontMetrics) st.fontMetrics = profile.fontMetrics;
    if (profile.fontBoldFile) st.fontBoldFile = profile.fontBoldFile;
    if (profile.fontMetricsBold) st.fontMetricsBold = profile.fontMetricsBold;
  }
  st.profileId = profile.id;
  return st;
}

export function saveProfile(name, payload, dir = PROFILES_DIR) {
  const id = String(name || '').trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!id) throw new Error('场景配置名不能为空');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return { id, file, profile: payload };
}
