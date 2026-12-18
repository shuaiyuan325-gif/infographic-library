#!/usr/bin/env node
// 场景配置 CLI：list / show <name> / save <name> [--palette <id>] [--slide-layout auto|16:9] [--require-footnote] [--desc <说明>]
import { listProfiles, loadProfile, saveProfile } from '../lib/profiles.mjs';
import { resolveStyle } from '../lib/palettes.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'list';
const flag = (name, def = null) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const has = (name) => args.includes(`--${name}`);

if (cmd === 'list') {
  const list = listProfiles();
  if (has('json')) {
    console.log(JSON.stringify(list, null, 2));
  } else {
    for (const p of list) {
      const lay = p.pptx?.layout || 'auto';
      const req = p.requireFootnote ? '严格脚注' : '默认脚注';
      console.log(`${p.id.padEnd(16)} ${(p.paletteId || 'custom').padEnd(20)} pptx:${lay.padEnd(5)} ${req}  ${p.description || p.name || ''}`);
    }
  }
} else if (cmd === 'show') {
  const name = args[1];
  if (!name) { console.error('用法：node scripts/profile.mjs show <name>'); process.exit(1); }
  console.log(JSON.stringify(loadProfile(name), null, 2));
} else if (cmd === 'save') {
  const name = args[1];
  if (!name) { console.error('用法：node scripts/profile.mjs save <name> [--palette <id>] [--slide-layout 16:9] [--require-footnote]'); process.exit(1); }
  const cur = resolveStyle();
  const payload = {
    name: flag('name', name),
    description: flag('desc', '自定义场景配置'),
    paletteId: flag('palette', cur.paletteId || 'report-navy-brick'),
    requireFootnote: has('require-footnote'),
    export: { scale: Number(flag('scale', 2)) || 2 },
    pptx: { layout: flag('slide-layout', 'auto') === '16:9' ? '16:9' : 'auto' },
  };
  const saved = saveProfile(name, payload);
  console.log(JSON.stringify(saved, null, 2));
} else {
  console.error('用法：node scripts/profile.mjs <list|show|save> [参数]');
  process.exit(1);
}
