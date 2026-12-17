// 校验层：防「选中了但数字被静默吞掉」——选型约束 + 数据键 + 渲染后文字存在性

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function svgPlainText(svg) {
  const noTags = svg.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
  return noTags
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ');
}

/** 数据块是否真的写了该模板要的主数据键 */
export function hasDataKey(dataBlock, dataKeys) {
  return (dataKeys || []).some((k) => new RegExp(`^\\s*${k}\\s*$`, 'm').test(dataBlock));
}

/**
 * @param {object} p
 * @param {object} p.template  catalog 里那一条
 * @param {string} p.dataBlock 以 data 开头的数据块
 * @param {string} p.svg  渲染结果
 * @param {string[]} [p.expectText] 必须出现在图上的文字（数字 / 关键标签）
 * @param {boolean} [p.mustShowValue]
 * @param {string[]|string|null} [p.footnote] 期望出现的口径脚注文字（传了就要校验 ig-footnote + 文字在图上）
 * @param {{misses?:{keyword:string,scene:string}[]}|null} [p.icons] 本次渲染的图标报告（有 misses = 有占位图标）
 */
export function validateOutput({ template, dataBlock, svg, expectText = [], mustShowValue = false, footnote = null, icons = null }) {
  const issues = [];
  if (!svg || !/<svg[\s>]/.test(svg)) issues.push({ code: 'no-svg', msg: '渲染结果不是 SVG' });
  if (!/viewBox="[^"]+"/.test(svg || '')) issues.push({ code: 'no-viewbox', msg: 'SVG 缺 viewBox' });
  const nanHits = ((svg || '').match(/\bNaN\b/g) || []).length;
  if (nanHits) {
    issues.push({
      code: 'svg-nan',
      msg: `SVG 里有 ${nanHits} 处 NaN（几何/坐标算不出，图会缺件或文字堆到左上角）：chart-* 的 value 必须传纯数字（"38%" 要写成 38，单位写进 desc）；改数据后重渲染`,
    });
  }
  if (!hasDataKey(dataBlock, template.dataKeys)) {
    issues.push({ code: 'data-key', msg: `数据块缺少主数据键 ${template.dataKeys.join('/')}（模板不会渲染任何条目）` });
  }
  if (mustShowValue && !template.supportsValue) {
    issues.push({ code: 'value-slot', msg: '模板条目组件不渲染 value，数值会丢' });
  }
  const text = svgPlainText(svg || '');
  const missing = expectText.filter((s) => !text.includes(String(s)));
  if (missing.length) issues.push({ code: 'missing-text', msg: `图上找不到这些文字：${missing.join('、')}`, missing });
  if (footnote) {
    if (!/id="ig-footnote"/.test(svg || '')) {
      issues.push({ code: 'footnote-missing', msg: '口径脚注后处理没生效（SVG 里没有 ig-footnote）' });
    } else {
      // 折行时的换行、以及落在行尾被丢弃的字段分隔符「｜」都不算丢字 → 归一化后再比
      const norm = (s) => String(s).replace(/[\s\u3000｜|]/g, '');
      const compact = norm(text);
      const want = (Array.isArray(footnote) ? footnote : [footnote]).map(norm).filter(Boolean);
      const lost = want.filter((s) => !compact.includes(s));
      if (lost.length) issues.push({ code: 'footnote-text', msg: `脚注里找不到：${lost.join('、')}（文字可能被截断或换行丢失）`, missing: lost });
    }
  }
  if (icons?.misses?.length) {
    const list = icons.misses.map((m) => (m.scene && m.scene !== 'icon' ? `${m.keyword}@${m.scene}` : m.keyword));
    issues.push({
      code: 'icon-miss',
      msg: `图标关键词未收录、用了占位符：${list.join('、')}（改 lib/icon-aliases.json 或换成已收录的 Lucide 名；占位图不应对外交付）`,
      missing: list,
    });
  }
  return { ok: issues.length === 0, issues };
}
