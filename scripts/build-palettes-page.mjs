// 生成配色库预览页 out/palettes.html：每套配色渲染一张真实样张（chart-column-simple）+ 色值/出处 + 对比度读数
// 对比度规则（P2-6）：主色/正文 vs bg ≥ 4.5:1、脚注灰 vs bg ≥ 3:1 为达标（不达标标红）；数据色 < 3:1 标黄提示
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadPalettes, resolveStyle, contrastAudit, auditPalette } from '../lib/palettes.mjs';
import { buildDsl, renderDsl, SKILL_ROOT } from '../lib/render.mjs';

const outDir = join(SKILL_ROOT, 'out');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

const { list, meta } = loadPalettes();
const cur = resolveStyle();

const SAMPLE_DATA = `data
  title 各渠道合作资金（万元）
  values
    - label 项目
      value 420
    - label 动漫
      value 310
    - label 影视
      value 180
    - label 文创
      value 90`;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const rendered = [];
for (const p of list) {
  const style = { palette: p.palette, colorPrimary: p.primary, colorBg: p.bg || '#FFFFFF', fontFamily: '' };
  const dsl = buildDsl('chart-column-simple', SAMPLE_DATA, style);
  const ca = auditPalette(p);
  try {
    const { svg, viewBox } = await renderDsl(dsl);
    rendered.push({ p, svg, viewBox, ok: true, ca });
  } catch (e) {
    rendered.push({ p, ok: false, err: e.message, ca });
  }
}

const CAT_LABEL = { engine: '引擎内置', trend: '年度色 / 趋势色', accessible: '无障碍 / 学术', report: '报告风' };
const curAudit = contrastAudit({ palette: cur.palette, primary: cur.colorPrimary, bg: cur.colorBg || '#FFFFFF' });
const passCount = rendered.filter((r) => r.ca.ok).length;
const badCount = list.length - passCount;
const warnGfxCount = rendered.filter((r) => r.ca.ok && r.ca.graphicWarn).length;

const hexChip = (c, ratio, forceBad = false) => {
  const cls = forceBad || ratio < 3 ? 'hx low' : 'hx';
  return `<span class="${cls}" title="${c} 对底色对比度 ${ratio}:1${ratio < 3 ? '（< 3，别做小字/细线）' : ''}">${c}<i class="rt">${ratio}</i></span>`;
};

const card = ({ p, svg, ok, err, ca }) => {
  const bg = p.bg || '#FFFFFF';
  const ratioMap = Object.fromEntries(ca.graphics.map((g) => [g.color, g.ratio]));
  const flagCls = !ca.ok ? 'bad' : ca.graphicWarn ? 'warn' : 'ok';
  const flagText = !ca.ok
    ? `对比度不达标（${ca.failures.map((f) => (f === 'primary' ? '主色' : '脚注')).join('+')}）`
    : ca.graphicWarn
      ? `主色/脚注达标 · 数据色偏浅 ${ca.lowGraphics.length}`
      : '对比度达标';
  const ct = (cls, label, ratio, required, okFlag, extra = '') =>
    `<span class="ct ${cls}"><b>${label}</b> ${ratio}:1 <em>${okFlag ? '✓ ≥' + required : '✗ <' + required}</em>${extra}</span>`;
  return `
<section class="pal" data-cat="${p.category}" data-contrast="${ca.ok ? 'ok' : 'bad'}" data-gfxwarn="${ca.graphicWarn ? '1' : '0'}" data-warn="${ca.warn ? '1' : '0'}">
  <div class="top">
    <div class="idline"><code class="pid">${esc(p.id)}</code><span class="cat c-${p.category}">${CAT_LABEL[p.category] || p.category}</span>${cur.paletteId === p.id ? '<span class="inuse">当前使用</span>' : ''}<span class="cflag ${flagCls}">${flagText}</span></div>
    <h2>${esc(p.name)}</h2>
    <p class="note">${esc(p.note)}</p>
    <p class="src">来源：${p.sourceUrl ? `<a href="${esc(p.sourceUrl)}" target="_blank" rel="noreferrer">${esc(p.source)}</a>` : esc(p.source)}</p>
  </div>
  <div class="swatches">
    <div class="bar">${p.palette.map((c) => `<i style="background:${c}" title="${c}"></i>`).join('')}</div>
    <div class="hexes"><span class="hx primary${ca.primary.pass ? '' : ' low'}" style="border-color:${p.primary}" title="主色 ${p.primary} 对底色 ${ca.primary.ratio}:1"><em>primary</em>${p.primary}<i class="rt">${ca.primary.ratio}</i></span>${p.palette.map((c) => hexChip(c, ratioMap[c] ?? 0)).join('')}<span class="hx bg" title="画布底色 ${bg}">bg ${bg}</span></div>
    <div class="ctbox">
      ${ct(ca.primary.pass ? 'ok' : 'bad', '主色 / 底色', ca.primary.ratio, 4.5, ca.primary.pass)}
      ${ct(ca.footnote.pass ? 'ok' : 'bad', '脚注 / 底色', ca.footnote.ratio, 3, ca.footnote.pass, `（${ca.footnote.color}${ca.darkBg ? ' 深底反色' : ''}）`)}
      ${ca.minGraphic ? ct(ca.graphicWarn ? 'warn' : 'ok', '数据色最低', ca.minGraphic.ratio, 3, !ca.graphicWarn, `（${ca.minGraphic.color}${ca.graphicWarn ? '，加标签/描边补偿' : ''}）`) : ''}
    </div>
  </div>
  <div class="sample">${ok ? svg : `<div class="fail">渲染失败：${esc(err)}</div>`}</div>
</section>`;
};

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>信息图库 · 配色库</title>
<style>
  :root{--ink:#1F3A5F;--line:#E3E7EC;--muted:#6B7683;--bg:#F6F7F9}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:#1c2530;font:14px/1.6 "Microsoft YaHei","PingFang SC",sans-serif;padding:32px 36px 60px}
  h1{font-size:24px;margin:0 0 4px;color:var(--ink)}
  .sub{color:var(--muted);margin:0 0 14px;max-width:980px}
  .stats{display:flex;gap:26px;flex-wrap:wrap;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 18px;margin-bottom:14px;max-width:900px}
  .stats div{display:flex;flex-direction:column}.stats b{font-size:20px;color:var(--ink);line-height:1.25}.stats span{font-size:12px;color:var(--muted)}
  .stats b.bad{color:#B3261E}
  .tabs{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
  .tabs button{border:1px solid var(--line);background:#fff;color:#33404e;border-radius:99px;padding:4px 12px;font:12.5px/1.5 inherit;cursor:pointer}
  .tabs button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
  .onlybad{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:#33404e;background:#fff;border:1px solid var(--line);border-radius:99px;padding:3px 11px;cursor:pointer;user-select:none}
  .onlybad input{margin:0;accent-color:#B3261E}
  .onlybad em{font-style:normal;color:#B3261E;font-weight:600}
  .grid{display:grid;grid-template-columns:1fr;gap:14px;max-width:1180px}
  .pal{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 18px 16px;display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:14px 26px}
  .pal[data-contrast="bad"]{border-color:#E7B4AF;box-shadow:inset 3px 0 0 #B3261E}
  @media(max-width:900px){.pal{grid-template-columns:1fr}}
  .idline{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px}
  .pid{font:11.5px Consolas,monospace;color:#8a5a2b;background:#FBF6EC;padding:1px 6px;border-radius:4px}
  .cat{font-size:11px;color:#fff;padding:1px 8px;border-radius:99px}
  .c-engine{background:#2F6F8F}.c-trend{background:#B5651D}.c-accessible{background:#2E7D5B}.c-report{background:#4A4E69}
  .inuse{font-size:11px;color:#1F6B3B;border:1px solid #B7DCC4;background:#F2FAF5;padding:1px 8px;border-radius:99px}
  .cflag{font-size:11px;padding:1px 8px;border-radius:99px;border:1px solid transparent}
  .cflag.ok{color:#1F6B3B;background:#F2FAF5;border-color:#B7DCC4}
  .cflag.warn{color:#7A4E06;background:#FFF6E0;border-color:#EBCF8E}
  .cflag.bad{color:#fff;background:#B3261E;border-color:#B3261E;font-weight:600}
  h2{font-size:17px;margin:2px 0 4px;color:#1c2530}
  .note{margin:0 0 4px;color:#33404e}
  .src{margin:0;font-size:12px;color:var(--muted)}
  .src a{color:#2C5F8A}
  .swatches{margin-top:6px}
  .bar{display:flex;height:34px;border-radius:8px;overflow:hidden;border:1px solid var(--line)}
  .bar i{flex:1}
  .hexes{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
  .hx{display:inline-flex;align-items:center;gap:4px;font:10.5px Consolas,monospace;color:#5b6673;background:#F4F6F8;border-radius:4px;padding:1px 5px;border:1px solid transparent}
  .hx .rt{font-style:normal;font-size:9.5px;color:#8a94a0;background:#fff;border-radius:3px;padding:0 3px}
  .hx.low{background:#FFF4E5;color:#7A4E06;border-color:#F0D3A6}
  .hx.low .rt{color:#9A5B0B}
  .hx.primary{color:#1c2530;border:1px solid #ccc;background:#fff}
  .hx.primary.low{background:#FDECEA;border-color:#E7B4AF;color:#8C1D18}
  .hx.primary.low .rt{color:#B3261E}
  .hx em{font-style:normal;color:#9aa4ae;margin-right:1px}
  .hx.bg{color:#5b6673}
  .ctbox{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
  .ct{font-size:11px;line-height:1.5;padding:2px 8px;border-radius:5px;border:1px solid var(--line);background:#FAFBFC;color:#33404e}
  .ct b{font-weight:600}
  .ct em{font-style:normal;margin-left:3px}
  .ct.ok{background:#F2FAF5;border-color:#B7DCC4;color:#1F5233}.ct.ok em{color:#1F6B3B}
  .ct.warn{background:#FFF6E0;border-color:#EBCF8E;color:#6E4708}.ct.warn em{color:#9A5B0B}
  .ct.bad{background:#FDECEA;border-color:#E7B4AF;color:#8C1D18}.ct.bad em{color:#B3261E;font-weight:600}
  .sample{grid-column:1/-1;max-width:560px;width:100%;margin:2px auto 0;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fff;display:flex;align-items:center;justify-content:center;padding:6px}
  .sample svg{width:100%;height:auto;display:block;max-height:300px}
  .fail{color:#B3261E;font-size:12px;padding:20px}
  .help{max-width:1180px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 18px;margin:18px 0 0;font-size:12.5px;color:#33404e}
  .help code{font:12px Consolas,monospace;color:#8a5a2b;background:#FBF6EC;padding:1px 5px;border-radius:4px}
  .help .lg{display:inline-block;padding:0 5px;border-radius:4px;border:1px solid #B7DCC4;background:#F2FAF5;color:#1F6B3B}
  .help .lw{display:inline-block;padding:0 5px;border-radius:4px;border:1px solid #EBCF8E;background:#FFF6E0;color:#6E4708}
  .help .lb{display:inline-block;padding:0 5px;border-radius:4px;border:1px solid #E7B4AF;background:#FDECEA;color:#8C1D18}
</style></head><body>
  <h1>信息图库 · 配色库</h1>
  <p class="sub">${meta.note}</p>
  <div class="stats">
    <div><b>${list.length}</b><span>套配色</span></div>
    <div><b>${Object.keys(CAT_LABEL).length}</b><span>类来源</span></div>
    <div><b class="${badCount ? 'bad' : ''}">${passCount} / ${list.length}</b><span>主色+脚注对比度达标${badCount ? `（${badCount} 套不达标）` : ''}</span></div>
    <div><b>${warnGfxCount}</b><span>套数据色偏浅（仅提示）</span></div>
    <div><b style="font-size:13px;padding-top:5px">${esc(cur.paletteId || 'custom')}</b><span>当前使用 · ${esc(cur.name)}（主色 ${curAudit.primary.ratio}:1）</span></div>
  </div>
  <div class="tabs" id="tabs">
    <button class="on" data-cat="all">全部 ${list.length}</button>
    ${Object.entries(CAT_LABEL).map(([k, v]) => `<button data-cat="${k}">${v} ${list.filter((p) => p.category === k).length}</button>`).join('')}
    <label class="onlybad"><input type="checkbox" id="onlybad"> 只看不达标（主色/脚注） <em>${badCount}</em></label>
  </div>
  <div class="grid" id="grid">${rendered.map(card).join('')}</div>
  <div class="help">
    <b>对比度规则</b>：<span class="lg">主色/正文 vs 底色 ≥ 4.5:1</span>、<span class="lg">脚注灰 vs 底色 ≥ 3:1</span> 必须达标（否则<span class="lb">标红</span>）；数据色 vs 底色 &lt; 3:1 只<span class="lw">标黄提示</span>（色块靠标签/描边区分，别当小字色）。每套的读数可由 <code>contrastAudit()</code> / <code>node scripts/palette.mjs show &lt;id&gt;</code> 复查，未达标时 <code>make.mjs</code> 会在生成前告警 <code>contrast-low</code>。<br>
    <b>切换</b>：<code>node scripts/palette.mjs use &lt;id&gt;</code> → 之后重新跑 make 生效。<br>
    <b>自定义</b>：<code>node scripts/palette.mjs custom --colors "#1F3A5F,#C8553D,#E8B84B" --primary #1F3A5F --bg #FFFFFF --name 我的模板</code><br>
    <b>从你提供的模板提取</b>：<code>node scripts/palette.mjs extract 模板.pptx|docx|html|css|svg --write</code>（Office 读 theme1.xml 主题色，HTML/CSS 按出现频次）<br>
    <b>单次覆盖</b>：<code>node scripts/make.mjs test/cases.json --only A --palette okabe-ito</code>（不改 style.json）
  </div>
  <script>
    const tabs = document.getElementById('tabs'), grid = document.getElementById('grid');
    const onlybad = document.getElementById('onlybad');
    let curCat = 'all';
    const apply = () => {
      grid.querySelectorAll('.pal').forEach((el) => {
        const okCat = curCat === 'all' || el.dataset.cat === curCat;
        const okBad = !onlybad.checked || el.dataset.contrast === 'bad';
        el.style.display = okCat && okBad ? '' : 'none';
      });
    };
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      curCat = b.dataset.cat;
      apply();
    });
    onlybad.addEventListener('change', apply);
  </script>
</body></html>`;

writeFileSync(join(outDir, 'palettes.html'), html, 'utf8');
console.log(
  'written',
  join(outDir, 'palettes.html'),
  'palettes=' + list.length,
  'rendered=' + rendered.filter((r) => r.ok).length,
  `contrast ok=${passCount}/${list.length}`,
  'bad=' + rendered.filter((r) => !r.ca.ok).map((r) => r.p.id).join(','),
);
