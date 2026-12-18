// Top1 + 2 个备选并排预览页：一次渲染前 3 个候选模板，方便用户直观挑选与记录否决日志
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { selectTemplate } from './select.mjs';
import { buildDsl, renderDsl } from './render.mjs';
import { addFootnote } from './footnote.mjs';
import { validateOutput } from './validate.mjs';
import { previewFontFaceCss } from './fonts.mjs';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * 渲染 Top1 + 2 备选并生成自包含 HTML 对比页（preview-<id>.html）。
 * @returns {{html:string, file:string|null, candidates:Array<object>, selection:object}}
 */
export async function renderTop3Preview(c, { catalog, style, outDir = null, footnote = null, noFootnote = false } = {}) {
  const sel = selectTemplate(c, catalog);
  const topIds = [sel.chosen?.id, ...(sel.alternatives || []).map((a) => a.id)].filter(Boolean).slice(0, 3);
  if (!topIds.length) throw new Error(`用例 ${c.id} 没选出可用模板`);

  const footSpec = noFootnote ? null : footnote ?? c.footnote ?? null;
  const expectText = [...(c.expectText || []), ...(c.shape?.values || [])];
  const candidates = [];

  for (let i = 0; i < topIds.length; i++) {
    const id = topIds[i];
    const tpl = catalog.templates.find((t) => t.id === id);
    const meta = i === 0 ? sel.chosen : sel.alternatives[i - 1];
    const dsl = buildDsl(id, c.data, style);
    let svg = '';
    let viewBox = '';
    let validation = { ok: false, issues: [] };
    let error = null;
    try {
      const rendered = await renderDsl(dsl);
      svg = rendered.svg;
      viewBox = rendered.viewBox;
      let foot = null;
      if (footSpec) {
        const fr = addFootnote(svg, footSpec, {
          style: style.footnote || {},
          bg: style.colorBg,
          fontFamily: style.fontFamily || '',
        });
        svg = fr.svg;
        viewBox = fr.viewBox;
        foot = fr.stats;
      }
      validation = validateOutput({
        template: tpl,
        dataBlock: c.data,
        svg,
        expectText,
        mustShowValue: !!c.shape?.mustShowValue,
        footnote: foot ? [foot.text] : null,
        icons: rendered.icons,
      });
    } catch (e) {
      error = e.message;
    }
    candidates.push({
      rank: i + 1,
      id,
      structure: tpl?.structure || meta?.structure || '',
      score: meta?.score ?? null,
      why: i === 0 ? sel.chosen?.why || [] : [],
      ok: !error && validation.ok,
      issues: validation.issues || [],
      error,
      viewBox,
      svg,
    });
  }

  const fontFace = previewFontFaceCss(style);
  const bg = style.colorBg || '#FFFFFF';
  const top1Id = candidates[0]?.id || '';
  const cardsHtml = candidates
    .map((cand) => {
      const badge = cand.rank === 1 ? 'Top 1（默认推荐）' : `备选 #${cand.rank - 1}`;
      const useCmd = `node scripts/ig.mjs make <输入文件> --only ${c.id} --template ${cand.id} --export`;
      const vetoCmd =
        cand.rank > 1 && top1Id
          ? `node scripts/ig.mjs veto add --case ${c.id} --chosen ${top1Id} --picked ${cand.id} --reason "不如备选"`
          : '';
      return `<section class="card${cand.rank === 1 ? ' top1' : ''}">
        <header>
          <span class="rank">${esc(badge)}</span>
          <code>${esc(cand.id)}</code>
          <span class="meta">得分 ${cand.score ?? '—'} · ${cand.ok ? '校验通过' : '有告警'}</span>
        </header>
        ${cand.why.length ? `<p class="why">推荐理由：${esc(cand.why.join('；'))}</p>` : ''}
        ${cand.error ? `<pre class="err">${esc(cand.error)}</pre>` : `<div class="stage" style="background:${esc(bg)}">${cand.svg}</div>`}
        <div class="cmd">
          <div><span>选用导出：</span><code>${esc(useCmd)}</code></div>
          ${vetoCmd ? `<div><span>记录改选：</span><code>${esc(vetoCmd)}</code></div>` : ''}
        </div>
      </section>`;
    })
    .join('\n');

  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>Top3 模板对比 · ${esc(c.name || c.id)}</title>
${fontFace ? `<style id="ig-fontface">${fontFace}</style>` : ''}<style>
  *{box-sizing:border-box}
  body{margin:0;padding:24px 28px 48px;background:#F6F7F9;color:#1c2530;font:14px/1.6 "Microsoft YaHei","PingFang SC",sans-serif}
  h1{margin:0 0 6px;font-size:20px;color:#1F3A5F}
  .sub{margin:0 0 18px;color:#59636E;font-size:13px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:18px;align-items:start}
  .card{background:#fff;border:1px solid #DCE2E8;border-radius:10px;padding:14px 16px}
  .card.top1{border-color:#1F3A5F;box-shadow:0 2px 10px rgba(31,58,95,.08)}
  .card header{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #EAEFF3}
  .rank{font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:#1F3A5F;color:#fff}
  .card:not(.top1) .rank{background:#59636E}
  code{font:12px Consolas,monospace;background:#F3F5F8;padding:2px 6px;border-radius:4px;color:#1F3A5F}
  .meta{margin-left:auto;font-size:12px;color:#59636E}
  .why{margin:0 0 10px;font-size:12.5px;color:#59636E}
  .stage{border:1px solid #EAEFF3;border-radius:6px;padding:8px;overflow:hidden}
  .stage svg{width:100%;height:auto;display:block;max-height:520px}
  .cmd{margin-top:10px;font-size:12px;color:#59636E;display:flex;flex-direction:column;gap:4px}
  .cmd code{display:inline-block;word-break:break-all;user-select:all}
  .err{color:#B3261E;font-size:12px;white-space:pre-wrap}
</style></head><body>
  <h1>Top3 模板并排对比 · ${esc(c.name || c.id)}</h1>
  <p class="sub">意图 <code>${esc(c.intent)}</code> · 家族 <code>${esc(sel.family)}</code> · 候选池 ${sel.poolSize} 个（硬否决 ${sel.vetoedCount} 个）· 配色「${esc(style.name || '默认')}」</p>
  <div class="grid">${cardsHtml}</div>
</body></html>`;

  let file = null;
  if (outDir) {
    if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
    file = join(outDir, `preview-${c.id}.html`);
    writeFileSync(file, html, 'utf8');
  }
  return { html, file, candidates, selection: sel };
}
