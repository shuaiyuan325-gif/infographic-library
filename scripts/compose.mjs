// 多图编排 CLI / 执行层（P2-1）：读 brief（一段话 + 数据集）→ lib/compose.mjs 规划 → 逐图调用 makeCase 渲染 → 写 index.html / correspondence.md / plan.json
// 用法：node scripts/compose.mjs <brief.json> [--out out] [--max-charts 3] [--plan-only]
//       [--palette <id> | --palette-from <模板文件> | --palette-colors "#1F3864,#C8553D"] [--style <style.json>]
//       [--require-footnote] [--export]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planBrief, correspondenceMarkdown, CHART_ROLE_ZH, ROLE_ZH, slugId } from '../lib/compose.mjs';
import { makeCase } from './make.mjs';
import { loadStyle, SKILL_ROOT } from '../lib/render.mjs';
import { styleFromFile, styleFromColors } from '../lib/palettes.mjs';
import { fontFaceCss } from '../lib/fonts.mjs';
import { exportFiles } from '../lib/export.mjs';
import { exportPptx } from '../lib/pptx.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function resolveComposeStyle({ style = null, paletteId = null, paletteFrom = null, paletteColors = null, stylePath = undefined } = {}) {
  if (style) return style;
  let st;
  if (paletteFrom) st = styleFromFile(paletteFrom);
  else if (paletteColors) st = styleFromColors(paletteColors);
  else st = loadStyle({ paletteId: paletteId || null, stylePath: stylePath || undefined });
  // 当次只覆盖配色时，文档字体字段仍沿用 style.json（同 make.mjs）
  if (paletteFrom || paletteColors) {
    try {
      const cur = loadStyle({ stylePath: stylePath || undefined });
      for (const k of ['fontFamily', 'fontFile', 'fontMetrics', 'fontBoldFile', 'fontMetricsBold', 'fontDisplayName']) st[k] = cur[k] || '';
    } catch { /* style.json 不可读时按内置字体渲染 */ }
  }
  return st;
}

function renderPage(plan, st) {
  const primary = st.colorPrimary || '#1F3A5F';
  const accent = (st.palette && st.palette[1]) || '#C8553D';
  const soft = (st.palette && st.palette[2]) || '#E8B84B';
  const chartBy = new Map(plan.charts.map((c) => [c.chartId, c]));
  const roleClass = { claim: 'r-claim', evidence: 'r-ev', caveat: 'r-cav', background: 'r-bg' };
  const chartsHtml = plan.charts.map((c) => {
    const roleZh = CHART_ROLE_ZH[c.role];
    const why = (c.selection?.why || []).map((w) => esc(w)).join(' · ');
    const alts = (c.selection?.alternatives || []).map((a) => `<code>${esc(a.id)}</code>`).join(' ');
    const v = c.validation || { ok: true, issues: [] };
    const issues = v.ok ? '' : `<pre class="err">${esc(v.issues.map((i) => i.msg || i).join('\n'))}</pre>`;
    const warns = (c.warnings || []).length ? `<pre class="warn">${esc(c.warnings.map((w) => '⚠ ' + w.msg).join('\n'))}</pre>` : '';
    const links = [
      `<a href="./case-${encodeURI(c.chartId)}.svg">SVG</a>`,
      `<a href="./case-${encodeURI(c.chartId)}.html">HTML 预览</a>`,
      c.exported ? `<a href="./${encodeURI(c.exported.svgText.split(/[\\/]/).pop())}">text.svg</a>` : '',
      c.exported ? `<a href="./${encodeURI(c.exported.png.split(/[\\/]/).pop())}">PNG</a>` : '',
      c.exported ? `<a href="./${encodeURI(c.exported.pdf.split(/[\\/]/).pop())}">PDF</a>` : '',
      c.exported?.pptx ? `<a href="./${encodeURI(c.exported.pptx.split(/[\\/]/).pop())}">PPTX（可改字）</a>` : '',
    ].filter(Boolean).join('');
    return `<article class="chart ${c.role}">
    <header>
      <span class="role ${c.role}">${roleZh}</span>
      <h2>${esc(c.title)}</h2>
      <span class="chip">意图 <code>${esc(c.intent)}</code></span>
      <span class="chip">模板 <code>${esc(c.templateId || '—')}</code></span>
      <span class="verdict ${v.ok ? 'ok' : 'fail'}">${v.ok ? '校验通过' : '校验不通过'}</span>
    </header>
    ${c.subtitle ? `<p class="sub">${esc(c.subtitle)}</p>` : ''}
    <div class="stage"><img src="./case-${encodeURI(c.chartId)}.svg" alt="${esc(c.title)}"></div>
    <div class="meta">
      <span>选型：<code>${esc(c.templateId || '—')}</code>${c.family ? `（${esc(c.family)}）` : ''}${why ? ` · ${why}` : ''}</span>
      <span>备选：${alts || '—'}</span>
      <span>脚注：${c.footnoteStats ? `+${c.footnoteStats.lines} 行 / +${c.footnoteStats.added}px` : '—'}</span>
      <span>图标：${c.icons ? `${c.icons.used.length} 个${c.icons.misses.length ? ` · 占位 ${c.icons.misses.length}` : ''}` : '—'}</span>
      <span>讲稿来源：${(c.sourceSentences || []).length ? `第 ${c.sourceSentences.map((i) => i + 1).join('、')} 句` : '—'}</span>
    </div>
    ${issues}${warns}
    <div class="links">${links}</div>
  </article>`;
  }).join('\n');

  const rowsHtml = plan.correspondence.map((r) => {
    const ids = r.chartIds?.length ? r.chartIds : r.chartId ? [r.chartId] : [];
    const chartCell = ids.length
      ? ids.map((id) => {
        const c = chartBy.get(id);
        return `${c ? `<span class="role mini ${c.role}">${CHART_ROLE_ZH[c.role]}</span>` : ''}<code>${esc(id)}</code>${c ? ` ${esc(c.title)}` : ''}`;
      }).join('<br>')
      : (r.role === 'caveat' ? '口径脚注' : '—');
    const note = r.note ? `<div class="note">${esc(r.note)}</div>` : '';
    return `<tr class="${roleClass[r.role] || ''}">
      <td class="num">${r.index + 1}</td>
      <td class="sent">${esc(r.text)}</td>
      <td><span class="role-tag ${roleClass[r.role] || ''}">${ROLE_ZH[r.role] || r.role}</span></td>
      <td>${chartCell}</td>
      <td>${esc(r.element || '—')}${note}</td>
    </tr>`;
  }).join('\n');

  const caveatsHtml = plan.caveats.length
    ? `<section class="block"><h2>口径提示（caveat）</h2><ul class="plain">${plan.caveats.map((c) => `<li><b>第 ${c.index + 1} 句</b>：${esc(c.text)}${c.mergedInto.length ? `<span class="merged">已并入 ${c.mergedInto.map((id) => `<code>${esc(id)}</code>`).join('、')} 的脚注 note</span>` : '<span class="merged warnin">未并入脚注，建议补 note</span>'}</li>`).join('')}</ul></section>`
    : '';
  const droppedHtml = plan.dropped.length
    ? `<section class="block"><h2>未入图的数据集</h2><ul class="plain">${plan.dropped.map((d) => `<li><code>${esc(d.chartId)}</code> ${esc(d.title)}：${esc(d.reason)}</li>`).join('')}</ul></section>`
    : '';
  const warnsAll = plan.warnings || [];
  const warningsHtml = warnsAll.length
    ? `<section class="block"><h2>编排告警（${warnsAll.length}）</h2>${warnsAll.map((w) => `<pre class="warn">⚠ <b>${esc(w.code)}</b> ${esc(w.msg)}</pre>`).join('')}</section>`
    : '';

  const mainCount = plan.charts.filter((c) => c.role === 'main').length;
  const supportCount = plan.charts.filter((c) => c.role === 'support').length;

  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>多图编排 · ${esc(plan.title)}</title>
<style>
  :root{--ink:${primary};--accent:${accent};--soft:${soft};--line:#E3E7EC;--muted:#6B7683;--bg:#F6F7F9}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:#1c2530;font:14px/1.65 "Microsoft YaHei","PingFang SC",sans-serif;padding:34px 36px 64px}
  .wrap{max-width:1120px;margin:0 auto}
  .hero{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px 26px;margin-bottom:18px;border-top:4px solid var(--ink)}
  .kicker{font-size:12px;letter-spacing:.08em;color:var(--muted);text-transform:uppercase}
  h1{font-size:25px;line-height:1.35;margin:6px 0 10px;color:var(--ink)}
  .claim{font-size:15.5px;line-height:1.75;margin:0 0 14px;padding-left:12px;border-left:3px solid var(--accent)}
  .stats{display:flex;flex-wrap:wrap;gap:10px 28px;font-size:12.5px;color:var(--muted)}
  .stats b{color:var(--ink);font-size:17px;margin-right:4px}
  h2{font-size:18px;margin:0;color:var(--ink)}
  .chart{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px 20px 14px;margin-bottom:18px}
  .chart.support{border-left:4px solid var(--accent)}
  .chart.main{border-left:4px solid var(--ink)}
  .chart header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;border-bottom:1px solid var(--line);padding-bottom:9px;margin-bottom:9px}
  .chart h2{flex:1;min-width:220px}
  .role{font-size:12px;color:#fff;padding:1px 10px;border-radius:99px;font-weight:600;white-space:nowrap}
  .role.main{background:var(--ink)} .role.support{background:var(--accent)}
  .role.mini{font-size:11px;padding:0 7px;margin-right:4px}
  .chip{font-size:12px;color:var(--muted);background:#F3F5F8;border:1px solid var(--line);border-radius:99px;padding:1px 9px}
  .verdict{font-size:12px;font-weight:700}.verdict.ok{color:#1F6B3B}.verdict.fail{color:#B3261E}
  .sub{margin:0 0 8px;font-size:12.5px;color:var(--muted)}
  .stage{border:1px solid var(--line);border-radius:10px;background:#fff;padding:10px 14px;display:flex;justify-content:center}
  .stage img{width:100%;height:auto;max-height:660px;object-fit:contain;display:block}
  .meta{display:flex;flex-wrap:wrap;gap:4px 22px;font-size:12px;color:var(--muted);margin-top:9px}
  code{font:12px Consolas,monospace;color:#8a5a2b;background:#FBF6EC;padding:1px 5px;border-radius:4px}
  .err{color:#B3261E;white-space:pre-wrap;font-size:12.5px;margin:6px 0}
  .warn{color:#8A5A00;background:#FDF6E3;border:1px solid #F0DDA8;border-radius:6px;padding:6px 10px;font-size:12px;white-space:pre-wrap;margin:6px 0}
  .links{display:flex;gap:8px 14px;flex-wrap:wrap;font-size:12.5px;margin-top:8px}
  .links a{color:var(--ink);text-decoration:none;border-bottom:1px dotted var(--ink)}
  .block,.table-sec{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px 20px;margin-bottom:18px}
  .table-sec h2{margin-bottom:4px}
  .hint{font-size:12.5px;color:var(--muted);margin:0 0 10px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th{text-align:left;font-weight:600;color:var(--muted);font-size:12px;border-bottom:1px solid var(--line);padding:6px 8px;background:#FAFBFC}
  td{border-bottom:1px solid #EEF1F4;padding:8px;vertical-align:top}
  td.num{width:34px;color:var(--muted);font-family:Consolas,monospace}
  td.sent{width:40%;line-height:1.7}
  .role-tag{font-size:11.5px;padding:1px 8px;border-radius:99px;white-space:nowrap}
  .r-claim .role-tag,.role-tag.r-claim{background:var(--ink);color:#fff}
  .r-ev .role-tag,.role-tag.r-ev{background:#E8F2F0;color:#0F6E62}
  .r-cav .role-tag,.role-tag.r-cav{background:#FDF6E3;color:#8A5A00}
  .r-bg .role-tag,.role-tag.r-bg{background:#EEF1F4;color:#55606c}
  .note{font-size:11.5px;color:var(--muted);margin-top:2px}
  .plain{margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.8}
  .merged{display:inline-block;margin-left:8px;font-size:11.5px;color:#1F6B3B;background:#E8F2F0;border-radius:4px;padding:0 6px}
  .merged.warnin{color:#8A5A00;background:#FDF6E3}
  footer{font-size:11.5px;color:var(--muted);text-align:center;margin-top:22px}
  @media print{body{background:#fff;padding:0}.chart,.hero,.block,.table-sec{break-inside:avoid;border-color:#ccc}.links{display:none}}
</style></head><body><div class="wrap">
  <header class="hero">
    <div class="kicker">多图编排 · ${esc(plan.briefId)}</div>
    <h1>${esc(plan.title)}</h1>
    ${plan.claim ? `<p class="claim">${esc(plan.claim.text)}</p>` : ''}
    <div class="stats">
      <span><b>${plan.sentenceCount}</b>讲稿句数</span>
      <span><b>${plan.charts.length}</b>张图（主图 ${mainCount} + 辅图 ${supportCount}）</span>
      <span><b>${plan.correspondence.filter((r) => r.chartId).length}</b>句已落到图上</span>
      <span><b>${plan.caveats.length}</b>条口径提示</span>
      <span>配色 ${esc(st.name || st.paletteId || '自定义')}</span>
    </div>
  </header>
  ${chartsHtml || '<section class="block"><p>没有生成任何图。</p></section>'}
  <section class="table-sec">
    <h2>讲稿—图元素对应表</h2>
    <p class="hint">每一句讲稿 → 角色（结论 / 证据 / 口径 / 背景）→ 对应哪张图 → 图上哪个元素；结论句对应主图标题，口径句对应脚注 note。</p>
    <table>
      <thead><tr><th>#</th><th>讲稿原句</th><th>角色</th><th>对应图</th><th>图上元素</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </section>
  ${caveatsHtml}${droppedHtml}${warningsHtml}
  <footer>由 scripts/compose.mjs 生成 · 计划 plan.json / 对应表 correspondence.md · 同一份 style.json 驱动全部图（字体与配色一致）</footer>
</div></body></html>`;
}

/**
 * 执行多图编排：规划 → 渲染 → 写文件
 * @param {object} brief 见 lib/compose.mjs
 * @param {object} [opts]
 * @returns {Promise<{plan:object, dir:string, files:object}>}
 */
export async function composeBrief(brief, {
  outBase = null,
  maxCharts = 3,
  paletteId = null,
  paletteFrom = null,
  paletteColors = null,
  stylePath = undefined,
  requireFootnote = false,
  doExport = false,
  noPptx = false,
  planOnly = false,
  style = null,
} = {}) {
  const plan = planBrief(brief, { maxCharts });
  if (planOnly) return { plan, dir: null, files: null };

  const st = resolveComposeStyle({ style, paletteId, paletteFrom, paletteColors, stylePath });
  const base = outBase ? resolve(outBase) : join(SKILL_ROOT, 'out');
  const dir = join(base, `compose-${slugId(plan.briefId, 'brief')}`);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const chartWarnings = [];
  for (const chart of plan.charts) {
    const caseSpec = {
      id: chart.chartId,
      name: chart.title,
      intent: chart.intent,
      shape: chart.shape,
      expectText: chart.expectText,
      footnote: chart.footnote,
      prefer: chart.prefer || undefined,
      data: chart.data,
    };
    const r = await makeCase(caseSpec, { outDir: dir, style: st, requireFootnote });
    chart.templateId = r.template.id;
    chart.family = r.sel.family;
    chart.selection = {
      chosen: r.template.id,
      why: r.sel.chosen?.why || [],
      alternatives: r.sel.alternatives,
      vetoedCount: r.sel.vetoedCount,
      poolSize: r.sel.poolSize,
    };
    chart.validation = r.validation;
    chart.warnings = r.warnings || [];
    chart.icons = { used: r.icons.used.map((x) => `${x.keyword}→${x.name}`), misses: r.icons.misses.map((x) => x.keyword) };
    chart.footnoteStats = r.footnote ? { lines: r.footnote.lines, added: r.footnote.added } : null;
    chart.files = r.files;
    for (const w of chart.warnings) chartWarnings.push({ code: w.code, msg: `[${chart.chartId}] ${w.msg}`, chartId: chart.chartId });
    if (doExport) {
      const face = fontFaceCss(st, { embed: true });
      const bg = st.colorBg || '#FFFFFF';
      const ex = exportFiles({
        svg: r.svg,
        viewBox: r.viewBox,
        outBase: join(dir, `case-${chart.chartId}`),
        bg,
        fontFace: face,
      });
      if (!noPptx) {
        // 讲稿命中的那几句 → 写进 PPTX 幻灯片备注，讲的时候不用另开稿
        const notes = (chart.sourceSentences || [])
          .map((i) => plan.correspondence.find((x) => x.index === i)?.text)
          .filter(Boolean)
          .join('\n');
        const pr = await exportPptx({
          svg: r.svg,
          viewBox: r.viewBox,
          outFile: join(dir, `case-${chart.chartId}.pptx`),
          bg,
          fontFace: face,
          fontFamily: st.fontFamily || '',
          scale: 3,
          title: chart.title,
          notes,
        });
        ex.files.pptx = pr.file;
        chart.pptx = { slide: pr.slide, textCount: pr.textCount, lines: pr.lines, warnings: pr.warnings };
      }
      chart.exported = ex.files;
      chart.pdfTextFix = ex.pdfTextFix || null;
    }
  }
  plan.warnings.push(...chartWarnings);
  plan.style = { name: st.name, paletteId: st.paletteId || 'custom', source: st.source || null, fontFamily: st.fontFamily || '' };

  const pagePath = join(dir, 'index.html');
  const mdPath = join(dir, 'correspondence.md');
  const planPath = join(dir, 'plan.json');
  plan.outputs = {
    dir,
    page: pagePath,
    table: mdPath,
    plan: planPath,
    charts: plan.charts.map((c) => ({ chartId: c.chartId, role: c.role, title: c.title, templateId: c.templateId, svg: c.files?.svg, html: c.files?.html, exported: c.exported || null })),
  };
  writeFileSync(pagePath, renderPage(plan, st));
  writeFileSync(mdPath, correspondenceMarkdown(plan));
  writeFileSync(planPath, JSON.stringify(plan, null, 2));
  return {
    plan,
    dir,
    files: {
      page: pagePath,
      table: mdPath,
      plan: planPath,
      charts: plan.outputs.charts,
    },
  };
}

// CLI
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name, def) => {
    const i = args.indexOf(`--${name}`);
    if (i < 0) return def;
    const v = args[i + 1];
    return v && !v.startsWith('--') ? v : true;
  };
  const has = (name) => args.includes(`--${name}`);
  const valued = new Set(['--out', '--max-charts', '--palette', '--palette-from', '--palette-colors', '--style']);
  const input = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
  if (!input) {
    console.error('用法：node scripts/compose.mjs <brief.json> [--out out] [--max-charts 3] [--plan-only] [--palette <id>|--palette-from <file>|--palette-colors "#aa,#bb"] [--style <style.json>] [--require-footnote] [--export]');
    process.exit(1);
  }
  const brief = JSON.parse(readFileSync(resolve(input), 'utf8'));
  const r = await composeBrief(brief, {
    outBase: flag('out', null),
    maxCharts: Number(flag('max-charts', 3)) || 3,
    paletteId: flag('palette', null),
    paletteFrom: flag('palette-from', null),
    paletteColors: flag('palette-colors', null),
    stylePath: flag('style', null) || undefined,
    requireFootnote: has('require-footnote'),
    doExport: has('export'),
    noPptx: has('no-pptx'),
    planOnly: has('plan-only'),
  });
  const { plan } = r;
  for (const w of plan.warnings) console.error(`⚠ [${w.code}] ${w.msg}`);
  if (r.dir) {
    console.log(JSON.stringify({
      briefId: plan.briefId,
      title: plan.title,
      sentenceCount: plan.sentenceCount,
      chartCount: plan.charts.length,
      layout: plan.meta.layout,
      claim: plan.claim,
      charts: plan.charts.map((c) => ({
        chartId: c.chartId,
        role: c.role,
        title: c.title,
        intent: c.intent,
        templateId: c.templateId,
        sourceSentences: c.sourceSentences,
        footnote: c.footnoteStats,
        icons: c.icons,
        exported: c.exported || undefined,
        validation: c.validation,
        warnings: c.warnings,
      })),
      correspondence: plan.correspondence,
      caveats: plan.caveats,
      dropped: plan.dropped,
      warnings: plan.warnings,
      outputs: { page: plan.outputs.page, table: plan.outputs.table, plan: plan.outputs.plan, dir: plan.outputs.dir },
    }, null, 2));
    if (!plan.charts.every((c) => c.validation.ok)) process.exitCode = 1;
  } else {
    console.log(JSON.stringify(plan, null, 2));
  }
}
