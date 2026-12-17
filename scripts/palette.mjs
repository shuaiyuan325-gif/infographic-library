#!/usr/bin/env node
// 配色库 CLI：询问 / 查看 / 切换 / 自定义 / 从模板提取配色
// 用法：
//   node scripts/palette.mjs ask                       ← 创建信息图时的必问：三选一（自备/库选/沿用）
//   node scripts/palette.mjs list
//   node scripts/palette.mjs show <id>
//   node scripts/palette.mjs use <id>
//   node scripts/palette.mjs custom --colors "#1F3A5F,#C8553D,#E8B84B" [--primary #1F3A5F] [--bg #FFFFFF] [--name 我的模板]
//   node scripts/palette.mjs extract <模板文件.pptx|docx|xlsx|html|css|svg> [--write] [--primary ..] [--bg ..] [--name ..] [--max 6]
//   node scripts/palette.mjs current
import { readFileSync } from 'node:fs';
import { loadPalettes, resolveStyle, writeStyle, paletteQuestion, contrastAudit, auditPalette, STYLE_PATH, HEX_RE } from '../lib/palettes.mjs';
import { extractPalette } from '../lib/extract-palette.mjs';

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  return args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const has = (name) => args.includes(`--${name}`);

function fmtSwatches(p) {
  return p.palette.map((c) => c).join(' ');
}

function out(s) {
  process.stdout.write(s + '\n');
}

/** 一行对比度摘要（P2-6）：主色/脚注不达标会明确写出来 */
function contrastLine(ca) {
  const p = `主色/底 ${ca.primary.ratio}:1 ${ca.primary.pass ? '✓' : '✗(<4.5)'}`;
  const f = `脚注/底 ${ca.footnote.ratio}:1 ${ca.footnote.pass ? '✓' : '✗(<3)'}`;
  const g = ca.minGraphic ? `数据色最低 ${ca.minGraphic.ratio}:1${ca.graphicWarn ? ' ⚠(<3，可做图形勿做小字)' : ' ✓'}` : '';
  return `对比度：${p} ｜ ${f}${g ? ' ｜ ' + g : ''}${ca.ok ? '' : `  → 不达标（${ca.failures.join('+')}）`}`;
}

if (!cmd || cmd === 'help' || cmd === '--help') {
  out('用法：node scripts/palette.mjs <ask|list|show <id>|use <id>|custom ...|extract <file>|current>');
  process.exit(0);
}

if (cmd === 'ask') {
  // 创建信息图时的「配色来源」询问载荷：Agent 直接把 options 转成提问（三选一），用户答完按 hint 执行
  out(JSON.stringify(paletteQuestion(), null, 2));
  process.exit(0);
}

if (cmd === 'list') {
  const { list } = loadPalettes();
  const cur = resolveStyle();
  out(`当前：${cur.paletteId || 'custom'} · ${cur.name}（${cur.source}）\n`);
  for (const p of list) {
    const ca = auditPalette(p);
    out(`${p.id.padEnd(34)} ${p.category.padEnd(10)} ${p.primary} (${ca.primary.ratio}${ca.ok ? '' : ' !'})  ${p.palette.join(' ')}  ${p.name}`);
  }
  out(`\n共 ${list.length} 套（主色后括号为对底对比度，! = <4.5 不达标）。切换：node scripts/palette.mjs use <id>`);
  process.exit(0);
}

if (cmd === 'show') {
  const id = args[1];
  const { map, list } = loadPalettes();
  const p = map[id];
  if (!p) { console.error(`未知 id：${id}（可用：${list.map((x) => x.id).join(', ')}）`); process.exit(1); }
  out(JSON.stringify({ ...p, _contrast: auditPalette(p) }, null, 2));
  process.exit(0);
}

if (cmd === 'use') {
  const id = args[1];
  const { map, list } = loadPalettes();
  if (id === 'custom') {
    const st = JSON.parse(readFileSync(STYLE_PATH, 'utf8'));
    if (!st.custom || !Array.isArray(st.custom.palette) || st.custom.palette.length < 2) {
      console.error('还没有保存过自定义配色：先运行 custom 或 extract <模板> --write');
      process.exit(1);
    }
    writeStyle({ paletteMode: 'custom' });
    out(`已切回自定义配色：${st.custom.name || '自定义配色'}（${st.custom.palette.join(' ')}）`);
    process.exit(0);
  }
  if (!map[id]) { console.error(`未知 id：${id}（可用：${list.map((x) => x.id).join(', ')} 或 custom）`); process.exit(1); }
  writeStyle({ paletteMode: 'preset', paletteId: id });
  out(`已切换到预设配色：${id}（${map[id].name}）——已写入 style.json`);
  const ca = auditPalette(map[id]);
  out(contrastLine(ca));
  if (!ca.ok) out('⚠ 该套配色主色/脚注对比度不达标：适合图形或大标题；正文/小字请换配色或加深底色。');
  out(`提示：重新渲染（node scripts/make.mjs ...）后生效；当前已生成的图不会自动变。`);
  process.exit(0);
}

if (cmd === 'custom') {
  const colorsRaw = flag('colors', '');
  const colors = String(colorsRaw).split(',').map((s) => s.trim()).filter(Boolean);
  if (colors.length < 2) { console.error('需要 --colors "#1F3A5F,#C8553D,#E8B84B"（至少 2 个）'); process.exit(1); }
  const bad = colors.find((c) => !HEX_RE.test(c));
  if (bad) { console.error(`色值不合法：${bad}（要 #RRGGBB）`); process.exit(1); }
  const primary = flag('primary', colors[0]);
  const bg = flag('bg', '#FFFFFF');
  if (!HEX_RE.test(primary)) { console.error(`--primary 不合法：${primary}`); process.exit(1); }
  if (!HEX_RE.test(bg)) { console.error(`--bg 不合法：${bg}`); process.exit(1); }
  const name = flag('name', '自定义配色');
  writeStyle({ paletteMode: 'custom', custom: { name, palette: colors, primary, bg, source: 'manual' } });
  out(`已写入自定义配色：${name}｜主色 ${primary}｜底色 ${bg}｜色板 ${colors.join(' ')}`);
  const ca = contrastAudit({ palette: colors, primary, bg });
  out(contrastLine(ca));
  if (!ca.ok) out('⚠ 对比度不达标（主色/底 < 4.5 或 脚注/底 < 3）：正文会偏淡，建议加深主色或换底色。');
  out(`style.json 已切到 paletteMode=custom。想恢复预设：node scripts/palette.mjs use report-navy-brick`);
  process.exit(0);
}

if (cmd === 'extract') {
  const file = args.slice(1).find((a) => !a.startsWith('--') && !['true', 'false'].includes(a) && !/^#/.test(a) && a !== flag('primary', null) && a !== flag('bg', null) && a !== flag('name', null) && a !== flag('max', null));
  if (!file) { console.error('用法：node scripts/palette.mjs extract <模板文件> [--write]'); process.exit(1); }
  let ex;
  try { ex = extractPalette(file); } catch (e) { console.error('提取失败：' + e.message); process.exit(1); }
  const max = Number(flag('max', 6)) || 6;
  const palette = (ex.palette || []).slice(0, max);
  const primary = flag('primary', ex.primary);
  const bg = flag('bg', ex.bg || '#FFFFFF');
  out(JSON.stringify({ file, tool: ex.tool, primary, bg, palette, slots: ex.slots || undefined, counts: ex.counts || undefined }, null, 2));
  if (has('write')) {
    if (palette.length < 2) { console.error('提取到的可用色不足 2 个，无法写入'); process.exit(1); }
    const name = flag('name', `来自模板：${file.split(/[\\/]/).pop()}`);
    writeStyle({ paletteMode: 'custom', custom: { name, palette, primary, bg, source: `extract:${file}` } });
    out(`\n已写入自定义配色：${name}\n主色 ${primary}｜底色 ${bg}｜色板 ${palette.join(' ')}`);
    out(contrastLine(contrastAudit({ palette, primary, bg })));
  } else {
    out('\n（未写入。确认后加 --write，或手动：node scripts/palette.mjs custom --colors "' + palette.join(',') + '" --primary ' + primary + ' --bg ' + bg + '）');
  }
  process.exit(0);
}

if (cmd === 'current') {
  const st = resolveStyle();
  out(JSON.stringify({ ...st, contrast: contrastAudit({ palette: st.palette, primary: st.colorPrimary, bg: st.colorBg }) }, null, 2));
  process.exit(0);
}

console.error(`未知子命令：${cmd}`);
process.exit(1);
