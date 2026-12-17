// 模板目录检索页（out/catalog.html）：纯函数生成，无外部依赖。
// 静态表把 276 个模板全部渲染进 HTML（不开 JS 也能看）；内联脚本只做 家族卡 / 搜索 / 过滤 / 计数。
// 搜索索引 = 模板 ID + 结构 + 数据键 + 条目组件 + 中文关键词（结构名提示、家族名、方向、数值/图标/弃用）。
// 与 build-catalog.mjs 共用 FAMILY_META；改关键词提示改 STRUCTURE_HINTS（改完跑 node test/check-catalog.mjs）。

export const FAMILY_META = {
  chart: { zh: '统计图', use: '数值序列 / 占比 / 词频，要给准确数', color: '#0F6E62' },
  compare: { zh: '对比', use: '双方对峙、逐条对照、SWOT、左右层级比较', color: '#C8553D' },
  hierarchy: { zh: '层级 / 树', use: '从属、拆解、分类、思维导图、分层结构', color: '#1F3A5F' },
  list: { zh: '并列要点', use: '同级条目罗列，无先后无层级', color: '#7A5C1E' },
  quadrant: { zh: '四象限', use: '两个维度交叉定位', color: '#6A4C93' },
  relation: { zh: '关系 / 网络', use: '对象之间有连线、流程依赖、网络', color: '#2C5F8A' },
  sequence: { zh: '顺序 / 流程', use: '步骤、阶段、时间线、路线图、漏斗、金字塔', color: '#3F6B3C' },
};
export const FAMILY_ORDER = ['chart', 'compare', 'hierarchy', 'list', 'quadrant', 'relation', 'sequence'];

// 意图 → 家族（与 lib/select.mjs 的 FAMILY_OF_INTENT 一致；check-catalog 会断言两边不漂移）
export const FAMILY_INTENTS = {
  chart: ['trend', 'composition', 'distribution', 'ranking'],
  compare: ['compare', 'quadrant'],
  hierarchy: ['hierarchy'],
  list: ['list'],
  quadrant: [],
  relation: ['relation'],
  sequence: ['steps', 'process', 'timeline', 'conversion'],
};
export const INTENT_ZH = {
  compare: '对比',
  trend: '趋势',
  composition: '构成',
  distribution: '分布',
  ranking: '排名',
  steps: '步骤',
  process: '流程',
  timeline: '时间线',
  conversion: '转化/漏斗',
  hierarchy: '层级',
  relation: '关系',
  quadrant: '四象限',
  list: '并列要点',
};
export const INTENT_NOTE = {
  quadrant: '选 compare 家族里 compare-quadrant-* 结构（旧 quadrant-* 已弃用）',
  compare: 'compare-binary-* 要求恰好 2 个根节点；SWOT 用 compare-swot',
  timeline: '按时间先后排的点，建议 ≥3 个时间点',
  conversion: '漏斗/阶梯/转化路径，按阶段递减',
};

// 结构名 / 模板 ID → 中文检索词（用户搜「漏斗」「饼图」「时间线」要能命中）
export const STRUCTURE_HINTS = [
  [/funnel/, ['漏斗']],
  [/pyramid/, ['金字塔']],
  [/timeline/, ['时间线', '时间轴']],
  [/roadmap/, ['路线图', '规划']],
  [/mindmap/, ['思维导图', '脑图']],
  [/wordcloud/, ['词云']],
  [/chart-pie|(^|-)pie(-|$)|donut/, ['饼图', '环形图', '占比']],
  [/list-sector/, ['扇形', '分栏']],
  [/line/, ['折线', '趋势']],
  [/bar|column/, ['柱状图', '条形图']],
  [/quadrant/, ['四象限', '矩阵']],
  [/swot/, ['SWOT', '优势劣势']],
  [/waterfall/, ['瀑布', '增减']],
  [/steps|stairs/, ['步骤', '阶梯', '进阶']],
  [/snake/, ['蛇形', '蜿蜒']],
  [/zigzag/, ['之字形', '折线路径']],
  [/circular|circle-arrows/, ['循环', '环形流程']],
  [/network/, ['网络', '关系图']],
  [/dagre|flow/, ['流程', '有向图']],
  [/tree|structure/, ['树形', '结构图']],
  [/interaction/, ['交互', '关联']],
  [/compare-binary/, ['对比', '双边', 'VS']],
  [/compare-hierarchy/, ['层级对比', '左右对照']],
  [/list-grid/, ['卡片网格', '宫格']],
  [/list-row/, ['列表', '条目']],
  [/list-column/, ['分栏', '栏目']],
  [/capsule|pill/, ['胶囊']],
  [/badge/, ['徽章']],
  [/progress/, ['进度']],
  [/mountain/, ['山峰', '里程碑']],
  [/cylinder/, ['圆柱', '立体']],
  [/3d/, ['3D']],
  [/filter/, ['筛选']],
];

const ORIENT_ZH = { lr: '横向', tb: '纵向' };

/** 结构中文提示词（用于行内 chips 与搜索） */
export function zhTagsOf(tpl) {
  const s = `${tpl.id} ${tpl.structure}`;
  const out = [];
  for (const [re, words] of STRUCTURE_HINTS) {
    if (re.test(s)) for (const w of words) if (!out.includes(w)) out.push(w);
  }
  return out;
}

/** 一条模板的全部关键词（去重、保持顺序） */
export function keywordsOf(tpl) {
  const kws = [];
  const push = (w) => {
    if (w && !kws.includes(w)) kws.push(w);
  };
  push(tpl.familyZh);
  push(FAMILY_META[tpl.family]?.zh);
  push(tpl.family);
  for (const w of zhTagsOf(tpl)) push(w);
  if (tpl.orient === 'lr') push('横向');
  if (tpl.orient === 'tb') push('纵向');
  if (tpl.supportsValue) push('数值');
  if (tpl.hasIcon) push('图标');
  if (tpl.deprecated) push('弃用');
  return kws;
}

/** data-kw：搜索用的全文索引（小写） */
export function searchTextOf(tpl) {
  return [tpl.id, tpl.structure, ...(tpl.dataKeys || [tpl.dataKey]), ...(tpl.itemTypes || []), ...keywordsOf(tpl)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

/**
 * 过滤模板（与页面内联脚本判断顺序一致：家族 → 数值 → 弃用 → 方向 → 关键词 AND）
 * @param {Array} templates
 * @param {{family?:string, q?:string, onlyValue?:boolean, hideDeprecated?:boolean, orient?:string}} opts
 */
export function filterCatalog(templates, opts = {}) {
  const { family = '', q = '', onlyValue = false, hideDeprecated = true, orient = '' } = opts;
  const kws = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return templates.filter((t) => {
    if (family && t.family !== family) return false;
    if (onlyValue && !t.supportsValue) return false;
    if (hideDeprecated && t.deprecated) return false;
    if (orient && t.orient !== orient) return false;
    if (kws.length) {
      const txt = searchTextOf(t);
      for (const k of kws) if (!txt.includes(k)) return false;
    }
    return true;
  });
}

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * 生成完整检索页 HTML
 * @param {object} p
 * @param {object} p.catalog       catalog.json 内容（templates / families / total / source）
 * @param {Array}  [p.cases]       test/cases.json（取 expect.chosen 做「参考用例」）
 * @param {Set|Array|null} [p.existingCases]  out/ 下实际存在的 case-<id>.html；null = 不检查全显示
 * @param {Array}  [p.nav]         [{href,label}] 顶部导航（只传实际存在的）
 * @param {Date|string} [p.generatedAt]
 */
export function buildCatalogHtml({ catalog, cases = [], existingCases = null, nav = [], generatedAt = new Date() }) {
  const templates = catalog.templates || [];
  const total = templates.length;
  const famCounts = {};
  const famStructures = {};
  const famDeprecated = {};
  for (const t of templates) {
    famCounts[t.family] = (famCounts[t.family] || 0) + 1;
    famStructures[t.family] ||= new Set();
    famStructures[t.family].add(t.structure);
    if (t.deprecated) famDeprecated[t.family] = (famDeprecated[t.family] || 0) + 1;
  }
  const structureTotal = new Set(templates.map((t) => t.structure)).size;
  const valueTotal = templates.filter((t) => t.supportsValue).length;
  const deprecatedTotal = templates.filter((t) => t.deprecated).length;

  // 模板 → 参考用例（来自 test/cases.json 的 expect.chosen；只给 out/ 里实际存在的用例）
  const existing = existingCases === null ? null : new Set(existingCases);
  const caseByTpl = new Map();
  for (const c of cases) {
    const chosen = c.expect?.chosen;
    if (!chosen) continue;
    if (existing && !existing.has(c.id)) continue;
    if (!caseByTpl.has(chosen)) caseByTpl.set(chosen, []);
    caseByTpl.get(chosen).push(c);
  }

  const stTime = (generatedAt instanceof Date ? generatedAt.toISOString() : String(generatedAt)).slice(0, 16).replace('T', ' ');

  const famCards = FAMILY_ORDER.filter((f) => famCounts[f]).map((f) => {
    const m = FAMILY_META[f] || { zh: f, color: '#6B7683' };
    const nStruct = famStructures[f].size;
    const dep = famDeprecated[f] ? ` · ${famDeprecated[f]} 个已弃用` : '';
    const key = templates.find((t) => t.family === f)?.dataKeys?.join(' + ') || '';
    const intents = (FAMILY_INTENTS[f] || []).join(' / ');
    return `<button type="button" class="fcard" data-fam="${esc(f)}" title="${esc(m.use)}">
    <span class="dot" style="background:${m.color}"></span>
    <b>${esc(m.zh)}</b><em>${esc(f)}</em>
    <span class="n">${famCounts[f]}</span>
    <small>${nStruct} 种结构 · 数据键 <code>${esc(key)}</code>${dep}</small>
  </button>`;
  }).join('\n  ');

  // 页面行按家族固定顺序分组（同族按 ID），读起来是「统计图 → 对比 → 层级 → …」而不是引擎注册表的混合顺序
  const famRank = (f) => {
    const i = FAMILY_ORDER.indexOf(f);
    return i < 0 ? FAMILY_ORDER.length : i;
  };
  const sorted = [...templates].sort((a, b) => famRank(a.family) - famRank(b.family) || a.id.localeCompare(b.id));
  const rowsHtml = sorted.map((t) => {
    const m = FAMILY_META[t.family] || { zh: t.familyZh, color: '#6B7683' };
    const tags = zhTagsOf(t).slice(0, 3);
    const ex = (caseByTpl.get(t.id) || []).map((c) => `<a href="case-${esc(c.id)}.html" title="${esc(c.name || '')}">${esc(c.id)}</a>`).join(' ');
    const oriZh = ORIENT_ZH[t.orient] || '—';
    return `<tr data-fam="${esc(t.family)}" data-id="${esc(t.id)}" data-or="${esc(t.orient || '')}" data-val="${t.supportsValue ? '1' : '0'}" data-dep="${t.deprecated ? '1' : '0'}" data-kw="${esc(searchTextOf(t))}">
    <td><span class="tag" style="background:${m.color}">${esc(m.zh)}</span></td>
    <td class="tid">${esc(t.id)}${t.deprecated ? ' <span class="dep">已弃用</span>' : ''}</td>
    <td><code>${esc(t.structure)}</code></td>
    <td><code>${esc((t.dataKeys || [t.dataKey]).join(' + '))}</code></td>
    <td>${esc((t.itemTypes || []).join(' + ') || '—')}</td>
    <td>${oriZh}</td>
    <td class="c">${t.supportsValue ? '✓' : '—'}</td>
    <td class="hints">${tags.length ? tags.map((w) => `<span class="hint">${esc(w)}</span>`).join('') : '—'}</td>
    <td class="ex">${ex ? `例 ${ex}` : '—'}</td>
  </tr>`;
  }).join('\n');

  const intentRows = Object.keys(INTENT_ZH).map((it) => {
    const fam = Object.keys(FAMILY_INTENTS).find((f) => FAMILY_INTENTS[f].includes(it));
    const m = fam ? FAMILY_META[fam] : null;
    return `<tr><td><code>${esc(it)}</code></td><td>${esc(INTENT_ZH[it])}</td><td>${fam ? `<span class="tag" style="background:${m.color}">${esc(m.zh)}</span> <code>${esc(fam)}</code>` : '—'}</td><td>${esc(INTENT_NOTE[it] || FAMILY_META[fam]?.use || '')}</td></tr>`;
  }).join('\n');

  const navHtml = nav.length ? `<nav>${nav.map((n) => `<a href="${esc(n.href)}">${esc(n.label)}</a>`).join('')}</nav>` : '';

  const script = `(function () {
  var rows = Array.prototype.slice.call(document.querySelectorAll('#tb tr[data-fam]'));
  var total = rows.length;
  var cards = Array.prototype.slice.call(document.querySelectorAll('.fcard'));
  var q = document.getElementById('q');
  var cnt = document.getElementById('cnt');
  var onlyVal = document.getElementById('onlyVal');
  var hideDep = document.getElementById('hideDep');
  var ori = document.getElementById('ori');
  var clearBtn = document.getElementById('clear');
  var empty = document.getElementById('empty');
  var fam = '';
  function apply() {
    var kws = q.value.trim().toLowerCase().split(/\\s+/).filter(Boolean);
    var n = 0;
    for (var i = 0; i < rows.length; i++) {
      var d = rows[i].dataset;
      var ok = (!fam || d.fam === fam) && (!onlyVal.checked || d.val === '1') &&
        (!hideDep.checked || d.dep === '0') && (!ori.value || d.or === ori.value);
      if (ok && kws.length) {
        for (var j = 0; j < kws.length; j++) {
          if (d.kw.indexOf(kws[j]) < 0) { ok = false; break; }
        }
      }
      rows[i].style.display = ok ? '' : 'none';
      if (ok) n++;
    }
    cnt.textContent = n + ' / ' + total + ' 个模板';
    if (empty) empty.style.display = n ? 'none' : '';
    try {
      var p = new URLSearchParams();
      if (q.value.trim()) p.set('q', q.value.trim());
      if (fam) p.set('family', fam);
      if (onlyVal.checked) p.set('val', '1');
      if (!hideDep.checked) p.set('dep', '1');
      if (ori.value) p.set('ori', ori.value);
      var s = p.toString();
      if (history.replaceState) history.replaceState(null, '', s ? '?' + s : location.pathname);
    } catch (e) {}
  }
  cards.forEach(function (c) {
    c.addEventListener('click', function () {
      var on = c.classList.contains('on');
      cards.forEach(function (x) { x.classList.remove('on'); });
      fam = on ? '' : c.dataset.fam;
      if (!on) c.classList.add('on');
      apply();
    });
  });
  q.addEventListener('input', apply);
  onlyVal.addEventListener('change', apply);
  hideDep.addEventListener('change', apply);
  ori.addEventListener('change', apply);
  clearBtn.addEventListener('click', function () {
    q.value = ''; onlyVal.checked = false; hideDep.checked = true; ori.value = '';
    fam = ''; cards.forEach(function (x) { x.classList.remove('on'); });
    apply(); q.focus();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) {
      e.preventDefault(); q.focus();
    } else if (e.key === 'Escape') {
      q.value = ''; apply(); q.blur();
    }
  });
  // 支持分享链接：?q=漏斗&family=sequence&val=1&dep=1&ori=lr（筛选状态同步回地址栏）
  try {
    var params = new URLSearchParams(location.search);
    if (params.get('q')) q.value = params.get('q');
    if (params.get('family')) {
      fam = params.get('family');
      cards.forEach(function (x) { if (x.dataset.fam === fam) x.classList.add('on'); });
    }
    if (params.get('val') === '1') onlyVal.checked = true;
    if (params.get('dep') === '1') hideDep.checked = false;
    if (params.get('ori')) ori.value = params.get('ori');
  } catch (e) {}
  apply();
})();`;

  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>信息图库 · 模板目录（${total} 条）</title>
<style>
  :root{--ink:#1F3A5F;--line:#E3E7EC;--muted:#6B7683;--bg:#F6F7F9}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:#1c2530;font:14px/1.55 "Microsoft YaHei","PingFang SC",sans-serif;padding:30px 34px 56px}
  h1{font-size:24px;margin:0 0 4px;color:var(--ink)}
  .sub{color:var(--muted);margin:0 0 14px;font-size:13px}
  nav{display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;margin:0 0 16px}
  nav a{color:#2C5F8A;text-decoration:none;border-bottom:1px dashed #B8C7D6}
  nav a:hover{border-bottom-style:solid}
  .stats{display:flex;gap:24px;flex-wrap:wrap;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 16px;margin:0 0 14px}
  .stats div{display:flex;align-items:baseline;gap:6px}
  .stats b{font-size:18px;color:var(--ink);line-height:1.2}
  .stats span{font-size:12px;color:var(--muted)}
  .fcards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:14px}
  .fcard{position:relative;text-align:left;background:#fff;border:1px solid var(--line);border-radius:10px;padding:11px 14px 10px;cursor:pointer;font:inherit;color:inherit;display:grid;grid-template-columns:12px 1fr auto;grid-template-rows:auto auto;gap:2px 8px;align-items:center}
  .fcard:hover,.fcard.on{border-color:var(--ink);box-shadow:0 2px 8px rgba(31,58,95,.12)}
  .fcard.on{background:#F4F8FC}
  .fcard .dot{width:10px;height:10px;border-radius:50%}
  .fcard b{font-size:15px;color:var(--ink)}
  .fcard em{font-style:normal;color:var(--muted);font-size:11.5px}
  .fcard .n{grid-row:1;grid-column:3;font-weight:700;font-size:18px;color:var(--ink)}
  .fcard small{grid-column:1/-1;color:var(--muted);font-size:11.5px;margin-top:3px}
  .bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 10px}
  input[type=search]{flex:1 1 260px;min-width:220px;padding:8px 12px;border:1px solid var(--line);border-radius:8px;font:inherit;background:#fff}
  input[type=search]:focus{outline:2px solid #C9D9EA;border-color:var(--ink)}
  .bar label{display:flex;align-items:center;gap:4px;font-size:12.5px;color:#33404e;white-space:nowrap;user-select:none}
  .bar select{border:1px solid var(--line);border-radius:6px;padding:5px 7px;background:#fff;font:12.5px inherit;color:#33404e}
  .bar button{border:1px solid var(--line);background:#fff;color:#33404e;border-radius:6px;padding:5px 11px;font:12.5px inherit;cursor:pointer}
  .bar button:hover{border-color:var(--ink)}
  .cnt{color:var(--muted);font-size:12.5px;white-space:nowrap}
  kbd{font:11px Consolas,monospace;border:1px solid var(--line);border-radius:3px;padding:0 4px;background:#fff;color:#6B7683}
  .wrap{background:#fff;border:1px solid var(--line);border-radius:10px;overflow:auto;max-height:calc(100vh - 360px);min-height:280px}
  table{border-collapse:collapse;width:100%;font-size:12.5px}
  th{position:sticky;top:0;z-index:1;background:#FBFCFD;border-bottom:1px solid var(--line);text-align:left;padding:8px 10px;color:var(--muted);font-weight:600;white-space:nowrap}
  td{padding:6px 10px;border-bottom:1px solid #F0F2F5;vertical-align:top}
  tr:hover td{background:#F8FAFC}
  .tid{font-family:Consolas,monospace;color:#1c2530;white-space:nowrap}
  code{font:11.5px Consolas,monospace;color:#8a5a2b;background:#FBF6EC;padding:1px 5px;border-radius:4px;white-space:nowrap}
  .tag{color:#fff;font-size:11px;padding:1px 7px;border-radius:99px;white-space:nowrap}
  .dep{font-size:10.5px;color:#B3261E;border:1px solid #F0C2BE;background:#FDF2F1;border-radius:99px;padding:0 6px;margin-left:4px;font-family:inherit}
  .hint{display:inline-block;font-size:11px;color:#4A5563;background:#F1F4F7;border-radius:4px;padding:1px 6px;margin:0 3px 2px 0;white-space:nowrap}
  .c{text-align:center;color:#1F6B3B;font-weight:700}
  .ex{white-space:nowrap;color:var(--muted)}
  .ex a{color:#2C5F8A;font-family:Consolas,monospace;text-decoration:none}
  .ex a:hover{text-decoration:underline}
  #empty td{text-align:center;color:var(--muted);padding:30px 12px;font-size:13px}
  .help{background:#fff;border:1px solid var(--line);border-radius:10px;padding:0 16px 4px;margin:14px 0 0;font-size:12.5px;color:#33404e}
  .help summary{cursor:pointer;padding:10px 0;font-weight:600;color:var(--ink)}
  .help table{width:auto;min-width:520px;margin:0 0 10px}
  .help th,.help td{padding:5px 10px;font-size:12px}
  .help code{white-space:normal}
  .tip{font-size:12px;color:var(--muted);margin:0 0 10px}
  @media(max-width:760px){body{padding:18px 14px 40px}}
</style></head><body>
  <h1>信息图库 · 模板目录</h1>
  <p class="sub">从 ${esc(catalog.source || '@antv/infographic')} 注册表自动抽取 · ${total} 个模板 / ${Object.keys(famCounts).length} 个家族 · 点家族卡筛选，输入关键字过滤（多个词用空格 AND）· 构建于 ${esc(stTime)} UTC</p>
  ${navHtml}
  <div class="stats">
    <div><b>${total}</b><span>模板</span></div>
    <div><b>${Object.keys(famCounts).length}</b><span>家族</span></div>
    <div><b>${structureTotal}</b><span>种结构</span></div>
    <div><b>${valueTotal}</b><span>支持显示数值</span></div>
    <div><b>${deprecatedTotal}</b><span>已弃用（默认隐藏）</span></div>
  </div>
  <div class="fcards">
  ${famCards}
  </div>
  <div class="bar">
    <input id="q" type="search" placeholder="搜模板名 / 结构 / 数据键 / 中文词，如 funnel、饼图、时间线、compares（按 / 聚焦）" autocomplete="off">
    <label><input type="checkbox" id="onlyVal"> 仅支持数值</label>
    <label><input type="checkbox" id="hideDep" checked> 隐藏已弃用</label>
    <select id="ori" title="方向">
      <option value="">方向：全部</option>
      <option value="lr">横向 lr</option>
      <option value="tb">纵向 tb</option>
    </select>
    <button type="button" id="clear">清空</button>
    <span class="cnt" id="cnt"></span>
  </div>
  <div class="wrap"><table>
    <thead><tr><th>家族</th><th>模板 ID</th><th>结构</th><th>数据键</th><th>条目组件</th><th>方向</th><th>数值</th><th>中文关键词</th><th>参考用例</th></tr></thead>
    <tbody id="tb">
${rowsHtml}
    <tr id="empty" style="display:none"><td colspan="9">没有匹配的模板。可「清空」筛选；四象限模板在「对比」家族（<code>compare-quadrant-*</code>），旧 <code>quadrant-*</code> 已弃用。</td></tr>
    </tbody>
  </table></div>
  <div class="help">
    <details>
      <summary>怎么用这页挑模板 / 换模板</summary>
      <p class="tip">选定意图后由选型器出 Top1 + 2 备选；本页用来<b>看全量、换模板、确认字段要求</b>。强制某个模板：</p>
      <p><code>node scripts/make.mjs test/cases.json --only A --template &lt;模板ID&gt;</code>　（仍会校验字段/数值/文字是否真的出现在图上）</p>
      <details><summary>意图 → 家族 对照（13 个意图）</summary>
        <table><thead><tr><th>意图</th><th>中文</th><th>家族</th><th>说明</th></tr></thead><tbody>
${intentRows}
        </tbody></table>
      </details>
    </details>
  </div>
<script>
${script}
</script>
</body></html>`;
}
