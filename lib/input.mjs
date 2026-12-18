// 统一输入解析层：支持 原始 DSL JSON / 结构化 JSON / CSV / Markdown 表格
// 目标：让单图入口 make.mjs 不再强迫用户手写缩进敏感的 AntV DSL。
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { datasetToDsl, parseDslData, inferIntent, slugId } from './compose.mjs';

function parseCsvLine(line, sep = ',') {
  const cells = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === sep) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/** 解析 Markdown 表格或 CSV/TSV 文本为 { headers, rows, title } */
export function parseTableText(text, ext = '') {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  let title = '';
  const mdLines = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (!title && /^#\s+/.test(t)) { title = t.replace(/^#+\s*/, '').trim(); continue; }
    if (t.startsWith('|') && t.includes('|')) mdLines.push(t);
  }
  if (mdLines.length >= 2 && (ext === '.md' || mdLines.some((l) => /^\|[\s:-]+\|/.test(l)))) {
    const cleanRow = (l) => l.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const headers = cleanRow(mdLines[0]);
    const body = mdLines.slice(1).filter((l) => !/^\|?[\s:|-]+\|?$/.test(l)).map(cleanRow);
    return { title, headers, rows: body };
  }

  const nonEmpty = lines.map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (nonEmpty.length < 2) throw new Error('表格输入至少需要 1 行表头 + 1 行数据');
  const sep = ext === '.tsv' || (nonEmpty[0].includes('\t') && !nonEmpty[0].includes(',')) ? '\t' : ',';
  const headers = parseCsvLine(nonEmpty[0], sep);
  const rows = nonEmpty.slice(1).map((l) => parseCsvLine(l, sep)).filter((r) => r.some(Boolean));
  return { title, headers, rows };
}

function isNumericLike(v) {
  return /^-?[\d,.]+(?:\s*[%万亿元家笔个天年])?$/.test(String(v ?? '').trim());
}

/** 把表格转换为结构化 case 对象 */
export function tableToCase(text, { filePath = '', intent = '', title = '' } = {}) {
  const ext = extname(filePath).toLowerCase();
  const parsed = parseTableText(text, ext);
  const { headers, rows } = parsed;
  const caseTitle = title || parsed.title || (filePath ? basename(filePath, ext) : '表格信息图');
  const id = slugId(filePath ? basename(filePath, ext) : caseTitle, 'table');

  // 判断表格形态：
  // 1) 3 列且第 2/3 列不是“说明/描述/备注/icon” → 视为双侧对比（列 1=维度，列 2=方案 A，列 3=方案 B）
  const isDescCol = (h) => /^(desc|说明|描述|备注|详情|note)$/i.test(String(h || '').trim());
  const isIconCol = (h) => /^(icon|图标)$/i.test(String(h || '').trim());
  if (headers.length === 3 && !isDescCol(headers[2]) && !isIconCol(headers[2]) && (intent === 'compare' || !intent)) {
    const sides = [1, 2].map((ci) => ({
      label: headers[ci] || `方案 ${ci}`,
      children: rows.map((r) => ({ label: r[0] || '', value: r[ci] || '' })),
    }));
    return normalizeCase({ id, name: caseTitle, title: caseTitle, intent: intent || 'compare', kind: 'compare', sides });
  }

  // 2) 常规列表/序列/统计图：第 1 列 label，其余列按表头映射到 value / desc / icon
  const valIdx = headers.findIndex((h, i) => i > 0 && (/^(value|数值|值|金额|数量|占比|得分|指标)$/i.test(h) || rows.every((r) => isNumericLike(r[i]))));
  const descIdx = headers.findIndex((h, i) => i > 0 && i !== valIdx && isDescCol(h));
  const iconIdx = headers.findIndex((h, i) => i > 0 && isIconCol(h));
  const items = rows.map((r) => {
    const it = { label: r[0] || '' };
    if (valIdx > 0 && r[valIdx]) it.value = r[valIdx];
    else if (headers.length >= 2 && descIdx !== 1 && iconIdx !== 1 && r[1]) it.value = r[1];
    if (descIdx > 0 && r[descIdx]) it.desc = r[descIdx];
    else if (headers.length >= 3 && valIdx === 1 && iconIdx !== 2 && r[2]) it.desc = r[2];
    if (iconIdx > 0 && r[iconIdx]) it.icon = r[iconIdx];
    return it;
  });

  const allPlainNums = items.every((it) => it.value != null && /^-?\d+(?:\.\d+)?$/.test(String(it.value).trim()));
  const kind = allPlainNums ? 'series' : 'list';
  return normalizeCase({ id, name: caseTitle, title: caseTitle, intent: intent || undefined, kind, items });
}

function buildAutoShape(c, facts, intent) {
  const values = facts.values.slice(0, 12);
  const negative = facts.items.some((it) => /^\s*[-−]/.test(String(it.value || '')));
  const n = facts.topItems.length || facts.items.length;
  const shape = {
    n,
    mustShowValue: c.mustShowValue ?? values.length > 0,
    values,
  };
  if (intent === 'compare') shape.twoSides = facts.topItems.length === 2;
  if (intent === 'quadrant') shape.quadrant = true;
  if (intent === 'relation') shape.relations = true;
  if (intent === 'trend') shape.timePoints = n;
  if (negative) shape.negative = true;
  if (c.incremental || (intent === 'list' && negative)) shape.incremental = true;
  if (c.noIcon) shape.noIcon = true;
  if (c.words) shape.words = true;
  return { ...shape, ...(c.shape || {}) };
}

/**
 * 归一化单条 case：
 *  - 已有 `data` 字符串（原始 DSL 格式）→ 原样保留，100% 向后兼容；
 *  - 结构化对象（有 kind / items / sides / root / nodes / values）→ 自动编译成 DSL 并推断 intent/shape/expectText。
 */
export function normalizeCase(raw, idx = 0) {
  if (!raw || typeof raw !== 'object') throw new Error('用例必须是对象');
  if (typeof raw.data === 'string' && raw.data.trim()) return raw;

  const dsl = datasetToDsl(raw);
  const facts = parseDslData(dsl);
  const intent = inferIntent(raw, facts);
  const shape = buildAutoShape(raw, facts, intent);
  const expectText = Array.isArray(raw.expectText)
    ? raw.expectText
    : facts.labels.filter((l) => l.length <= 24).slice(0, 6);

  return {
    ...raw,
    id: raw.id || slugId(raw.name || raw.title, `c${idx + 1}`),
    name: raw.name || raw.title || facts.title || `用例 ${idx + 1}`,
    intent,
    shape,
    expectText,
    data: dsl,
  };
}

/** 从文件路径加载用例列表（支持 .json / .csv / .tsv / .md） */
export function loadCasesFromFile(filePath, { intent = '' } = {}) {
  const ext = extname(filePath).toLowerCase();
  const rawText = readFileSync(filePath, 'utf8');
  if (ext === '.csv' || ext === '.tsv' || ext === '.md') {
    return [tableToCase(rawText, { filePath, intent })];
  }
  const parsed = JSON.parse(rawText);
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.cases) ? parsed.cases : [parsed];
  return list.map((item, i) => normalizeCase(item, i));
}
