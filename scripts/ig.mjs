#!/usr/bin/env node
// 统一命令行入口：node scripts/ig.mjs <子命令> [参数...]
// 子命令：make / preview / export / compose / palette / profile / font / icon / footnote / veto / score / fix-pdf
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const COMMANDS = {
  make: { script: 'scripts/make.mjs', desc: '单图生成（支持 JSON / 结构化 JSON / CSV / Markdown 表格）' },
  preview: { script: 'scripts/make.mjs', extra: ['--preview-top3'], desc: '渲染 Top1 + 2 个备选并排对比页（preview-<id>.html）' },
  export: { script: 'scripts/export.mjs', desc: '导出 .text.svg / .png / .pdf / .pptx（支持 --slide-layout 16:9）' },
  compose: { script: 'scripts/compose.mjs', desc: '多图编排：汇报稿 + 多数据集 → 主图 + 辅图 + 对应表' },
  palette: { script: 'scripts/palette.mjs', desc: '配色管理：ask / list / show / use / custom / extract / current' },
  profile: { script: 'scripts/profile.mjs', desc: '场景配置管理：list / show / save（打包配色、字体、脚注、PPTX 版心）' },
  font: { script: 'scripts/register-font.mjs', desc: '注册本地字体度量（TTF/OTF/TTC）' },
  icon: { script: 'scripts/icon.mjs', desc: '查询本地 Lucide 图标与中文别名' },
  footnote: { script: 'scripts/footnote.mjs', desc: '给已有 SVG 追加或替换口径脚注' },
  veto: { script: 'scripts/veto-log.mjs', desc: '否决日志与权重闭环：add / list / stats / suggest / apply / reset' },
  score: { script: 'scripts/score.mjs', desc: '黄金评测集跑分' },
  'fix-pdf': { script: 'scripts/fix-pdf.mjs', desc: '修复已有 PDF 的 ToUnicode 兼容字' },
};

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd || cmd === '-h' || cmd === '--help' || !COMMANDS[cmd]) {
  console.log('用法：node scripts/ig.mjs <子命令> [参数...]\n\n可用子命令：');
  for (const [name, def] of Object.entries(COMMANDS)) {
    console.log(`  ${name.padEnd(10)} ${def.desc}`);
  }
  process.exit(cmd && cmd !== '-h' && cmd !== '--help' ? 1 : 0);
}

const target = COMMANDS[cmd];
const argv = [join(ROOT, target.script), ...(target.extra || []), ...rest];
const r = spawnSync(process.execPath, argv, { stdio: 'inherit', cwd: process.cwd() });
process.exit(r.status ?? 1);
