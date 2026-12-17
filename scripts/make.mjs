// 一条用例走完全程：意图 → 选型 → 拼 DSL → 渲染 → 口径脚注（后处理）→ 校验 → 写文件（→ 可选导出 PNG/PDF/真text SVG）
// 用法：node scripts/make.mjs test/cases.json --only A [--out out] [--template <id> 强制模板]
//       [--palette <id> | --palette-from <模板文件> | --palette-colors "#1F3864,#C8553D"]
//       [--footnote "一行脚注" | --footnote-json <json>] [--export]
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { selectTemplate } from '../lib/select.mjs';
import { validateOutput } from '../lib/validate.mjs';
import { buildDsl, renderDsl, loadStyle, writeOutputs, SKILL_ROOT } from '../lib/render.mjs';
import { exportFiles } from '../lib/export.mjs';
import { exportPptx } from '../lib/pptx.mjs';
import { addFootnote, footnoteAudit } from '../lib/footnote.mjs';
import { styleFromFile, styleFromColors, contrastAudit } from '../lib/palettes.mjs';
import { registerStyleFont, fontFaceCss, previewFontFaceCss } from '../lib/fonts.mjs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const has = (name) => args.includes(`--${name}`);

export async function makeCase(c, { outDir, style, catalog, templateOverride, paletteId, paletteFrom, paletteColors, footnote, noFootnote, stylePath, requireFootnote = false } = {}) {
  const cat = catalog || JSON.parse(readFileSync(join(SKILL_ROOT, 'lib/catalog.json'), 'utf8'));
  let st = style;
  if (!st) {
    if (paletteFrom) st = styleFromFile(paletteFrom);
    else if (paletteColors) st = styleFromColors(paletteColors);
    else st = loadStyle({ paletteId: paletteId || c.palette || null, stylePath: stylePath || undefined });
    // 当次只覆盖配色时，字体仍沿用 style.json 里注册好的（palette 覆盖不该把文档字体弄丢）
    if (paletteFrom || paletteColors) {
      try {
        const cur = loadStyle({ stylePath: stylePath || undefined });
        for (const k of ['fontFamily', 'fontFile', 'fontMetrics', 'fontBoldFile', 'fontMetricsBold', 'fontDisplayName']) st[k] = cur[k] || '';
      } catch { /* style.json 不可读时按内置字体渲染 */ }
    }
  }
  // 自定义字体：渲染前必须把 style.fontFamily 的度量注册进引擎（否则标题截断、副标题错位）
  const font = registerStyleFont(st);
  const sel = selectTemplate(c, cat);
  const tplId = templateOverride || sel.chosen?.id;
  if (!tplId) throw new Error(`用例 ${c.id} 没选出模板`);
  const template = cat.templates.find((t) => t.id === tplId);
  const dsl = buildDsl(tplId, c.data, st);
  const { svg: rawSvg, viewBox: rawViewBox, icons } = await renderDsl(dsl);

  // 口径脚注 = 标准后处理：有脚注内容就自动加高画布 + 追加真 <text>（case.footnote / --footnote；--no-footnote 可关）
  const footSpec = noFootnote ? null : footnote ?? c.footnote ?? null;
  let svg = rawSvg;
  let viewBox = rawViewBox;
  let foot = null;
  if (footSpec) {
    const r = addFootnote(rawSvg, footSpec, { style: st.footnote || {}, bg: st.colorBg });
    svg = r.svg;
    viewBox = r.viewBox;
    foot = r.stats;
  }

  // 脚注体检（P2-2）：不写脚注 / 缺 source 或 period → 明确告警；--require-footnote 时直接判不通过
  const warnings = [];
  const footAudit = footnoteAudit(footSpec, st.footnote || {});
  if (!footAudit.hasFootnote) {
    warnings.push({
      code: 'footnote-gap',
      msg: '缺口径脚注：对外交付前请补「数据来源 source + 统计时间 period」（case.footnote 或 --footnote），这是标准步骤不是可选项',
    });
  } else if (!footAudit.okForDelivery) {
    warnings.push({
      code: 'footnote-partial',
      msg: `口径脚注不完整：缺 ${footAudit.missing.join('、')}（对外交付至少 source + period；现有字段：${footAudit.fields.join('、')}）`,
    });
  }
  const expectText = [...(c.expectText || []), ...(c.shape?.values || [])];
  // 对比度校验（P2-6）：主色/正文 vs 底 ≥ 4.5、脚注灰 vs 底 ≥ 3；不达标只告警（渲染照常，用户自行决定是否换色）
  const contrast = contrastAudit({ palette: st.palette, primary: st.colorPrimary, bg: st.colorBg || '#FFFFFF' });
  if (!contrast.ok) {
    const bits = [];
    if (!contrast.primary.pass) bits.push(`主色 ${contrast.primary.color}/底 ${contrast.bg} = ${contrast.primary.ratio}:1（< 4.5）`);
    if (!contrast.footnote.pass) bits.push(`脚注 ${contrast.footnote.color}/底 ${contrast.bg} = ${contrast.footnote.ratio}:1（< 3）`);
    warnings.push({
      code: 'contrast-low',
      msg: `配色「${st.name}」对比度不达标：${bits.join('；')}——正文/小字会偏淡，建议换主色/底色（node scripts/palette.mjs list 看各套读数）`,
    });
  }
  const validation = validateOutput({
    template,
    dataBlock: c.data,
    svg,
    expectText,
    mustShowValue: !!c.shape?.mustShowValue,
    footnote: foot ? [foot.text] : null,
    icons,
  });
  // 黄金用例：期望家族 / 期望 Top1 模板（锁住选型不漂移；--template 强制覆盖时跳过 chosen 检查）
  const expectIssues = [];
  if (c.expect?.family && c.expect.family !== sel.family) {
    expectIssues.push({ code: 'expect-family', msg: `期望家族 ${c.expect.family}，实际 ${sel.family}` });
  }
  if (!templateOverride && c.expect?.chosen && c.expect.chosen !== tplId) {
    const wHint = sel.weights
      ? `；当前否决日志权重生效：${sel.weights.map((x) => `${x.id} ${x.delta > 0 ? '+' : ''}${x.delta}`).join('、')}（非预期可 node scripts/veto-log.mjs reset）`
      : '';
    expectIssues.push({ code: 'selection-drift', msg: `期望选中 ${c.expect.chosen}，实际 ${tplId}（规则/权重变动请确认后更新用例 expect.chosen${wHint}）` });
  }
  if (expectIssues.length) {
    validation.issues.push(...expectIssues);
    validation.ok = false;
  }
  if (requireFootnote && warnings.length) {
    validation.issues.push(...warnings.map((w) => ({ ...w, code: 'footnote-required', msg: '【--require-footnote】' + w.msg })));
    validation.ok = false;
  }
  let files = null;
  if (outDir) {
    if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
    files = writeOutputs(outDir, `case-${c.id}`, svg, { title: c.name, fontFace: previewFontFaceCss(st) });
  }
  return { case: c, sel, template, style: st, font, dsl, svg, viewBox, footnote: foot, footAudit, contrast, warnings, icons, validation, files };
}

// CLI
if (process.argv[1] && (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('make.mjs'))) {
  const valued = new Set(['--out', '--only', '--template', '--palette', '--palette-from', '--palette-colors', '--footnote', '--footnote-json', '--style']);
  const input = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
  if (!input) {
    console.error('用法：node scripts/make.mjs <case.json 或 cases.json> [--only <id>] [--out <dir>] [--template <id>] [--palette <id>|--palette-from <file>|--palette-colors "#aa,#bb"] [--footnote "文本"|--footnote-json <json>|--no-footnote] [--require-footnote] [--style <style.json>] [--export]');
    process.exit(1);
  }
  const raw = JSON.parse(readFileSync(resolve(input), 'utf8'));
  const cases = Array.isArray(raw) ? raw : raw.cases ? raw.cases : [raw];
  const only = flag('only', null);
  const outDir = resolve(flag('out', join(SKILL_ROOT, 'out')));
  const paletteId = flag('palette', null);
  const paletteFrom = flag('palette-from', null);
  const paletteColors = flag('palette-colors', null);
  const footFlag = flag('footnote', null);
  const footJson = flag('footnote-json', null);
  let cliFootnote = null;
  if (footJson && footJson !== true) cliFootnote = JSON.parse(readFileSync(resolve(footJson), 'utf8'));
  else if (footFlag && footFlag !== true) {
    const t = String(footFlag);
    cliFootnote = /^[\[{]/.test(t.trim()) ? JSON.parse(t) : t;
  }
  for (const c of cases) {
    if (only && c.id !== only) continue;
    const r = await makeCase(c, {
      outDir,
      templateOverride: flag('template', null),
      paletteId: paletteId && paletteId !== true ? paletteId : null,
      paletteFrom: paletteFrom && paletteFrom !== true ? paletteFrom : null,
      paletteColors: paletteColors && paletteColors !== true ? paletteColors : null,
      footnote: cliFootnote,
      noFootnote: has('no-footnote'),
      stylePath: flag('style', null) || undefined,
      requireFootnote: has('require-footnote'),
    });
    for (const w of r.warnings || []) console.error(`⚠ [${c.id}] ${w.msg}`);
    let exported = null;
    if (has('export')) {
      const face = fontFaceCss(r.style, { embed: true });
      const bg = r.style.colorBg || '#FFFFFF';
      exported = exportFiles({
        svg: r.svg,
        viewBox: r.viewBox,
        outBase: join(outDir, `case-${c.id}`),
        bg,
        fontFace: face,
      });
      if (!has('no-pptx')) {
        const pr = await exportPptx({
          svg: r.svg,
          viewBox: r.viewBox,
          outFile: join(outDir, `case-${c.id}.pptx`),
          bg,
          fontFace: face,
          fontFamily: r.style.fontFamily || '',
          scale: 3,
          title: c.name || c.id,
        });
        exported.files.pptx = pr.file;
        exported.pptx = { slide: pr.slide, textCount: pr.textCount, lines: pr.lines, image: pr.image, warnings: pr.warnings };
      }
    }
    console.log(JSON.stringify({
      id: c.id,
      name: c.name,
      family: r.sel.family,
      chosen: r.template.id,
      alternatives: r.sel.alternatives.map((a) => a.id),
      vetoedCount: r.sel.vetoedCount,
      weights: r.sel.weights || null,
      palette: {
        source: r.style.source,
        id: r.style.paletteId || 'custom',
        name: r.style.name,
        primary: r.style.colorPrimary,
        bg: r.style.colorBg,
        contrast: r.contrast
          ? { ok: r.contrast.ok, primary: r.contrast.primary.ratio, footnote: r.contrast.footnote.ratio, minGraphic: r.contrast.minGraphic?.ratio ?? null }
          : null,
      },
      font: r.font?.registered ? { family: r.font.family, glyphs: r.font.glyphs, bold: !!r.font.bold } : { family: 'builtin (Alibaba PuHuiTi)' },
      footnote: r.footnote ? { lines: r.footnote.lines, addedHeight: r.footnote.added, viewBox: r.viewBox } : null,
      footnoteAudit: r.footAudit ? { fields: r.footAudit.fields, missing: r.footAudit.missing, okForDelivery: r.footAudit.okForDelivery } : null,
      warnings: r.warnings || [],
      icons: r.icons ? { used: r.icons.used.map((x) => `${x.keyword}→${x.name}`), misses: r.icons.misses.map((x) => x.keyword) } : null,
      validation: r.validation,
      files: r.files,
      exported: exported ? { files: exported.files, stats: exported.stats, pptx: exported.pptx, pdfTextFix: exported.pdfTextFix } : undefined,
    }, null, 2));
  }
}
