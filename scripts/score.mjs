// 黄金评测集跑分 CLI（P3-2）
// 用法：
//   node scripts/score.mjs                          # 读 out/cases-result.json（没有则重跑 30 条用例）
//   node scripts/score.mjs --run                    # 强制重跑全部用例（不写 SVG，只算分）
//   node scripts/score.mjs --from <json>            # 指定结果文件
//   node scripts/score.mjs --out <dir>              # 写 score.json / score.txt 的目录（默认 out）
//   node scripts/score.mjs --json                   # 终端只打 JSON
// 产物：<out>/score.json（指标 + 未命中 + 逐条记录）、<out>/score.txt（人读摘要）
// 退出码：全部达标 0；任一指标未达目标 1。
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GOLD_TARGETS, scoreRows, formatScore, toResultRow } from '../lib/score.mjs';
import { makeCase } from './make.mjs';

const root = join(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const has = (name) => args.includes(`--${name}`);

const outDir = resolve(root, String(flag('out', 'out')));
const fromPath = flag('from', join(outDir, 'cases-result.json'));
const casesPath = resolve(root, String(flag('cases', 'test/cases.json')));
const forceRun = has('run');

async function runCases() {
  const catalog = JSON.parse(readFileSync(join(root, 'lib/catalog.json'), 'utf8'));
  const cases = JSON.parse(readFileSync(casesPath, 'utf8'));
  const rows = [];
  for (const c of cases) {
    try {
      rows.push(toResultRow(await makeCase(c, { catalog })));
    } catch (e) {
      rows.push({
        id: c.id, name: c.name, intent: c.intent, expect: c.expect || null,
        chosen: null, alternatives: [], footnoteLines: 0, icons: null, warnings: [],
        footnoteAudit: null, ok: false, issues: [{ code: 'exception', msg: e.message }], error: e.message,
      });
    }
  }
  return rows;
}

let rows;
if (forceRun || !existsSync(fromPath)) {
  rows = await runCases();
} else {
  rows = JSON.parse(readFileSync(fromPath, 'utf8'));
  if (!Array.isArray(rows)) {
    console.error(`结果文件不是数组：${fromPath}`);
    process.exit(1);
  }
}

const score = scoreRows(rows, GOLD_TARGETS);
const report = { ...score, source: forceRun ? 'run' : fromPath };
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'score.json'), JSON.stringify(report, null, 2));
writeFileSync(join(outDir, 'score.txt'), formatScore(score) + '\n');

if (has('json')) console.log(JSON.stringify(report, null, 2));
else console.log(formatScore(score));
if (!score.pass) process.exitCode = 1;
