// 全量用例回归：意图 → 选型（含 expect.family/chosen 漂移检查）→ 渲染 → 图标/脚注/文字校验 → 报告页
// 用法：node test/run-cases.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { selectTemplate } from '../lib/select.mjs';
import { loadStyle } from '../lib/render.mjs';
import { toResultRow, scoreRows, formatScore } from '../lib/score.mjs';
import { makeCase } from '../scripts/make.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'out');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

const catalog = JSON.parse(readFileSync(join(root, 'lib/catalog.json'), 'utf8'));
const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
const style = loadStyle();

const results = [];
for (const c of cases) {
  let r;
  try {
    r = await makeCase(c, { outDir, style, catalog });
  } catch (e) {
    console.log(`${c.id} ${c.intent} ERROR ${e.message}`);
    results.push({ c, error: e.message, validation: { ok: false, issues: [{ code: 'exception', msg: e.message }] } });
    continue;
  }  results.push({ ...r, c });
  const { validation, template, sel } = r;
  console.log(
    `${c.id} ${c.intent.padEnd(11)} -> ${template.id.padEnd(46)} ${validation.ok ? 'OK' : 'FAIL ' + validation.issues.map((i) => i.msg).join(' | ')}` +
    `  (pool=${sel.poolSize} vetoed=${sel.vetoedCount})`
  );
}

const failed = results.filter((r) => !r.validation.ok);
const intentCount = {};
for (const c of cases) intentCount[c.intent] = (intentCount[c.intent] || 0) + 1;
const thinIntents = Object.entries(intentCount).filter(([, n]) => n < 2).map(([k]) => k);
const rows = results.map(toResultRow);
writeFileSync(join(outDir, 'cases-result.json'), JSON.stringify(rows, null, 2));
// 黄金评测集自动跑分（P3-2）：Top1 命中 / Top3 召回 / 渲染成功 / 脚注完整
const score = scoreRows(rows);
writeFileSync(join(outDir, 'score.json'), JSON.stringify(score, null, 2));
writeFileSync(join(outDir, 'score.txt'), formatScore(score) + '\n');
console.log(`意图覆盖（${Object.keys(intentCount).length} 个）：${Object.entries(intentCount).map(([k, n]) => `${k}×${n}`).join('  ')}${thinIntents.length ? `  ⚠ 不足 2 条：${thinIntents.join('、')}` : ''}`);
console.log(formatScore(score));

const FCOLOR = { chart: '#0F6E62', compare: '#C8553D', hierarchy: '#1F3A5F', list: '#7A5C1E', quadrant: '#6A4C93', relation: '#2C5F8A', sequence: '#3F6B3C' };
const cards = results.map((r) => {
  if (!r.sel) return `<section class="case bad"><h2>${r.c.id} · ${r.c.name}</h2><pre class="err">${r.error}</pre></section>`;
  const v = r.validation;
  const vetoTop = r.sel.vetoed.slice(0, 3).map((x) => `<li><code>${x.id}</code> — ${x.reason}</li>`).join('');
  return `<section class="case${v.ok ? '' : ' bad'}">
    <header>
      <span class="k">${r.c.id}</span>
      <h2>${r.c.name}</h2>
      <span class="tag" style="background:${FCOLOR[r.sel.family] || '#888'}">${r.sel.family}</span>
      <span class="verdict ${v.ok ? 'ok' : 'fail'}">${v.ok ? '通过' : '不通过'}</span>
    </header>
    <div class="chain">
      <span>意图 <code>${r.c.intent}</code></span>
      <span>选中 <code class="hit">${r.template.id}</code>${r.c.expect?.chosen ? '' : ' <em class="nounexp">未锁期望</em>'}</span>
      <span>备选 ${r.sel.alternatives.map((a) => `<code>${a.id}</code>`).join(' ') || '—'}</span>
      <span>池 ${r.sel.poolSize} → 否决 ${r.sel.vetoedCount}</span>
      ${r.sel.weights ? `<span class="warnflag">权重生效 ${r.sel.weights.map((x) => `${x.id} ${x.delta > 0 ? '+' : ''}${x.delta}`).join(' / ')}</span>` : ''}
      <span>脚注 ${r.footnote ? `+${r.footnote.lines} 行 / +${r.footnote.added}px` : '—'}</span>
      <span>图标 ${r.icons ? `${r.icons.used.length} 个${r.icons.misses.length ? ` · 占位 ${r.icons.misses.length}` : ''}` : '—'}</span>
      ${(r.warnings || []).length ? `<span class="warnflag">告警 ${r.warnings.length}：${r.warnings.map((w) => w.code).join(' / ')}</span>` : '<span>告警 0</span>'}
    </div>
    ${v.ok ? '' : `<pre class="err">${v.issues.map((i) => (i.msg || i)).join('\n')}</pre>`}
    ${(r.warnings || []).length ? `<pre class="warn">${r.warnings.map((w) => '⚠ ' + w.msg).join('\n')}</pre>` : ''}
    <div class="stage">${r.svg}</div>
  </section>`;
}).join('\n');

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>信息图库 · 用例回归（${results.length} 条 / ${Object.keys(intentCount).length} 意图）</title>
<style>
  :root{--ink:#1F3A5F;--line:#E3E7EC;--muted:#6B7683;--bg:#F6F7F9}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:#1c2530;font:14px/1.6 "Microsoft YaHei","PingFang SC",sans-serif;padding:32px 36px 60px}
  h1{font-size:24px;margin:0 0 4px;color:var(--ink)}
  .sub{color:var(--muted);margin:0 0 16px}
  .stats{display:flex;gap:26px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 18px;margin-bottom:18px;max-width:900px}
  .stats div{display:flex;flex-direction:column}.stats b{font-size:20px;color:var(--ink);line-height:1.2}.stats span{font-size:12px;color:var(--muted)}
  .stats b.bad{color:#B3261E}
  .case{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 18px 16px;margin-bottom:16px}
  .case.bad{border-color:#E7B4AF}
  .case header{display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--line);padding-bottom:8px;margin-bottom:8px}
  .case h2{font-size:17px;margin:0;color:var(--ink);flex:1}
  .k{font-size:11.5px;color:#fff;background:var(--ink);padding:1px 8px;border-radius:99px}
  .tag{color:#fff;font-size:11.5px;padding:1px 8px;border-radius:99px;font-family:Consolas,monospace}
  .verdict{font-size:12px;font-weight:700}.verdict.ok{color:#1F6B3B}.verdict.fail{color:#B3261E}
  .chain{display:flex;flex-wrap:wrap;gap:6px 20px;font-size:12.5px;color:var(--muted);margin-bottom:4px}
  code{font:12px Consolas,monospace;color:#8a5a2b;background:#FBF6EC;padding:1px 5px;border-radius:4px}
  code.hit{color:#fff;background:var(--ink)}
  details{font-size:12.5px;color:var(--muted);margin-bottom:8px}
  details ul{margin:4px 0 0 18px;padding:0}
  .stage{border:1px solid var(--line);border-radius:8px;overflow:hidden;padding:10px 14px;display:flex;justify-content:center}
  .stage svg{width:100%;height:auto;display:block;max-height:520px}
  .err{color:#B3261E;white-space:pre-wrap;font-size:12.5px;margin:6px 0}
  .warn{color:#8A5A00;background:#FDF6E3;border:1px solid #F0DDA8;border-radius:6px;padding:6px 10px;font-size:12px;white-space:pre-wrap;margin:6px 0}
  .warnflag{color:#8A5A00;font-weight:600}
  .nounexp{font-size:11px;color:#B3261E;font-style:normal}
  .coverage{font-size:12.5px;color:var(--muted);margin:-8px 0 18px;max-width:1100px;line-height:1.9}
  .coverage b{color:var(--ink);font-weight:600;margin-right:4px}
</style></head><body>
  <h1>信息图库 · 用例回归</h1>
  <p class="sub">${results.length} 条用例 / ${Object.keys(intentCount).length} 个意图 → catalog 选型（锁定期望家族与 Top1，漂移即报）→ 注入 style.json → 渲染 → 校验：期望文字、口径脚注、图标占位、数值槽位。黄金评测四项：Top1 命中率 / Top3 召回 / 渲染成功率 / 脚注完整率。</p>
  <div class="stats">
    <div><b>${results.length}</b><span>用例</span></div>
    <div><b>${results.filter((r) => r.validation.ok).length}</b><span>通过</span></div>
    <div><b>${failed.length}</b><span>失败</span></div>
    <div><b>${Object.keys(intentCount).length}</b><span>意图</span></div>
    <div><b>${catalog.total}</b><span>可选模板</span></div>
    ${Object.entries({
      top1: 'Top1 命中率', top3: 'Top3 召回', render: '渲染成功率', footnote: '脚注完整率',
    }).map(([k, label]) => {
      const m = score.metrics[k];
      return `<div><b class="${m.pass ? '' : 'bad'}">${(m.rate * 100).toFixed(1)}%</b><span>${label} ${m.hits}/${m.total}${m.pass ? '' : ' · 未达标'}</span></div>`;
    }).join('')}
  </div>
  <p class="coverage"><b>意图覆盖</b>${Object.entries(intentCount).map(([k, n]) => `<code>${k}</code>×${n}`).join('　')}${thinIntents.length ? `　⚠ 不足 2 条：${thinIntents.join('、')}` : ''}</p>
${cards}
</body></html>`;
writeFileSync(join(outDir, 'cases.html'), html);
console.log(`\n通过 ${results.length - failed.length}/${results.length}；报告 out/cases.html；跑分 out/score.json + out/score.txt`);
if (failed.length || !score.pass) process.exitCode = 1;
