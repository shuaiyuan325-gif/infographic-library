// 字体层：自定义字体度量注册（measury，供引擎排布/折行测量）+ 导出用的 @font-face CSS
// style.json 里 fontFamily 非空时必须有 fontMetrics（由 scripts/register-font.mjs 生成），否则引擎会用回退度量 → 标题截断。
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, isAbsolute, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerFont as registerMeasuryFont } from 'measury';

export const SKILL_ROOT = join(fileURLToPath(import.meta.url), '..', '..');

const FONT_FORMATS = {
  '.ttf': { mime: 'font/ttf', format: 'truetype' },
  '.otf': { mime: 'font/otf', format: 'opentype' },
  '.woff': { mime: 'font/woff', format: 'woff' },
  '.woff2': { mime: 'font/woff2', format: 'woff2' },
  '.ttc': { mime: 'font/collection', format: 'collection' },
};

const registered = new Map();

function absPath(p) {
  return isAbsolute(p) ? p : join(SKILL_ROOT, p);
}

/**
 * 给引擎注册 style 里的自定义字体度量（幂等）。必须在渲染前调用（makeCase 已自动调用）。
 * @returns {{registered:boolean, family?:string, glyphs?:number, bold?:boolean, reason?:string}}
 */
export function registerStyleFont(style) {
  const family = (style?.fontFamily || '').trim();
  if (!family) return { registered: false, reason: 'builtin' };
  if (!style.fontMetrics) {
    throw new Error(
      `style.json 设置了 fontFamily="${family}" 但没注册字体度量（fontMetrics）。` +
        `请先跑：node scripts/register-font.mjs <你的字体.ttf> --write（直接写字体名会让标题截断、副标题错位）`,
    );
  }
  const key = `${family}|${style.fontMetrics}|${style.fontMetricsBold || ''}`;
  if (registered.has(key)) return registered.get(key);

  let glyphs = 0;
  const add = (metricsFile, weight) => {
    const fp = absPath(metricsFile);
    if (!existsSync(fp)) throw new Error(`字体度量文件不存在：${fp}（重跑 scripts/register-font.mjs）`);
    const data = JSON.parse(readFileSync(fp, 'utf8'));
    glyphs = Math.max(glyphs, Object.keys(data.glyphs || {}).length);
    const aliases = [data._familyName, data._postscriptName].filter((a) => a && a !== family);
    // 以 style.json 的 fontFamily 为准注册（这才是 theme 里写进 SVG 的 family 名）；原字体名留作别名
    registerMeasuryFont({ ...data, fontFamily: family, aliases, fontWeight: weight ?? data.fontWeight ?? 400 });
    return data;
  };
  add(style.fontMetrics, 400);
  const bold = !!style.fontMetricsBold && existsSync(absPath(style.fontMetricsBold));
  if (bold) add(style.fontMetricsBold, 700);

  const res = { registered: true, family, glyphs, bold };
  registered.set(key, res);
  return res;
}

/** 预览 HTML 用：字体文件较小时内嵌 base64，超过阈值退回 file:// 链接（PNG/PDF 导出始终内嵌） */
export function previewFontFaceCss(style, { maxEmbedBytes = 12 * 1024 * 1024 } = {}) {
  if (!style?.fontFamily) return '';
  const hasFile = [style.fontFile, style.fontBoldFile].some((f) => f && existsSync(absPath(f)));
  if (!hasFile) return '';
  const maxSize = Math.max(...[style.fontFile, style.fontBoldFile].filter((f) => f && existsSync(absPath(f))).map((f) => statSync(absPath(f)).size));
  return fontFaceCss(style, { embed: maxSize <= maxEmbedBytes });
}

/**
 * @font-face CSS：fmt=svg 里 font-family 用的 style.fontFamily。
 * embed=true 用 base64 data URI（Chrome headless 导出 PNG/PDF 时保证「截图与文档字体一致」，不依赖系统已装字体）；
 * embed=false 用 file:// URL（体积小，但可能被浏览器本地文件策略拦截）。
 */
export function fontFaceCss(style, { embed = true } = {}) {
  const family = (style?.fontFamily || '').trim();
  if (!family) return '';
  const rules = [];
  const list = [
    [style.fontFile, 400, 'normal', ''],
    [style.fontBoldFile, 700, 'normal', ''],
  ];
  for (const [file, weight, fstyle, fallback] of list) {
    const raw = file || fallback;
    if (!raw) continue;
    const fp = absPath(raw);
    if (!existsSync(fp)) continue;
    const ext = extname(fp).toLowerCase();
    const f = FONT_FORMATS[ext] || FONT_FORMATS['.ttf'];
    let url;
    if (embed) {
      url = `data:${f.mime};base64,${readFileSync(fp).toString('base64')}`;
    } else {
      url = pathToFileURL(fp).href;
    }
    rules.push(`@font-face{font-family:"${family.replace(/"/g, '\\"')}";src:url("${url}") format("${f.format}");font-weight:${weight};font-style:${fstyle};font-display:block}`);
  }
  return rules.join('\n');
}
