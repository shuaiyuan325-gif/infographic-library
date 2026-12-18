// PDF 汉字 ToUnicode 兼容字修正（P2-4）：
//   现象：Chrome headless 打印 PDF 时，部分汉字在 ToUnicode CMap 里被映射成
//   康熙部首 / 兼容表意字码位（如「金」→ U+2FA6「⾦」、「一」→ U+2F00「⼀」），
//   视觉正常，但按原字搜索（「基础资金」）搜不到；复制出来也是部首字符。
//   做法：解析 PDF 的 xref / 对象流（经典 xref 表），找到所有字体的 /ToUnicode 流，
//   inflate → 对 CMap 目标码位做只针对兼容区的逐字符 NFKC 归一 → 重组 bfchar → deflate
//   → 重写对象流与 xref 表（同步、零依赖，只用 node:zlib）。
//   不改任何字形/排版，只改「字符 → Unicode」对照表；不影响视觉。
import { inflateSync, deflateSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';

/* ------------------------------ Unicode 归一 ------------------------------ */

/** 需要修正的兼容区：CJK 部首补充(Kangxi Radicals 等) / 兼容表意字 / 兼容表意字补充 */
export function isCompatCodePoint(cp) {
  return (cp >= 0x2e80 && cp <= 0x2fdf) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x2f800 && cp <= 0x2fa1f);
}

// 没有 NFKC 分解的部首补充字符 → 等价统一表意字（Unicode EquivalentUnifiedIdeograph.txt, UCD 18）
// 例：⻅(2EC5)→见、⻓(2ED3)→长、⻔(2ED4)→门、钅(2ED0)；NFKC 管不到的简体部首靠它回正。
const RADICAL_EQUIV = new Map([
  [0x2E81, 0x5382], [0x2E82, 0x4E5B], [0x2E83, 0x4E5A], [0x2E84, 0x4E59], [0x2E85, 0x4EBB], [0x2E86, 0x5182],
  [0x2E87, 0x20628], [0x2E88, 0x5200], [0x2E89, 0x5202], [0x2E8A, 0x535C], [0x2E8B, 0x353E], [0x2E8C, 0x5C0F],
  [0x2E8D, 0x5C10], [0x2E8E, 0x5140], [0x2E8F, 0x5C23], [0x2E90, 0x5C22], [0x2E91, 0x21BC2], [0x2E92, 0x5DF3],
  [0x2E93, 0x5E7A], [0x2E94, 0x5F51], [0x2E95, 0x2B739], [0x2E96, 0x5FC4], [0x2E97, 0x5FC3], [0x2E98, 0x624C],
  [0x2E99, 0x6535], [0x2E9B, 0x65E1], [0x2E9C, 0x65E5], [0x2E9D, 0x6708], [0x2E9E, 0x6B7A], [0x2EA0, 0x6C11],
  [0x2EA1, 0x6C35], [0x2EA2, 0x6C3A], [0x2EA3, 0x706C], [0x2EA4, 0x722B], [0x2EA5, 0x722C], [0x2EA6, 0x4E2C],
  [0x2EA7, 0x725B], [0x2EA8, 0x72AD], [0x2EA9, 0x738B], [0x2EAA, 0x24D14], [0x2EAB, 0x76EE], [0x2EAC, 0x793A],
  [0x2EAD, 0x793B], [0x2EAE, 0x25AD7], [0x2EAF, 0x7CF9], [0x2EB0, 0x7E9F], [0x2EB1, 0x7F53], [0x2EB2, 0x7F52],
  [0x2EB3, 0x34C1], [0x2EB4, 0x5197], [0x2EB5, 0x2626B], [0x2EB6, 0x7F8A], [0x2EB7, 0x2634C], [0x2EB8, 0x2634B],
  [0x2EB9, 0x8002], [0x2EBA, 0x8080], [0x2EBB, 0x807F], [0x2EBC, 0x8089], [0x2EBD, 0x26951], [0x2EBE, 0x8279],
  [0x2EBF, 0x827A], [0x2EC0, 0x827B], [0x2EC1, 0x864E], [0x2EC2, 0x8864], [0x2EC3, 0x8980], [0x2EC4, 0x897F],
  [0x2EC5, 0x89C1], [0x2EC6, 0x89D2], [0x2EC7, 0x278B2], [0x2EC8, 0x8BA0], [0x2EC9, 0x8D1D], [0x2ECA, 0x27FB7],
  [0x2ECB, 0x8F66], [0x2ECC, 0x8FB6], [0x2ECD, 0x8FB7], [0x2ECE, 0x8FB8], [0x2ECF, 0x9091], [0x2ED0, 0x9485],
  [0x2ED1, 0x9577], [0x2ED2, 0x9578], [0x2ED3, 0x957F], [0x2ED4, 0x95E8], [0x2ED5, 0x28E0F], [0x2ED6, 0x961D],
  [0x2ED7, 0x96E8], [0x2ED8, 0x9752], [0x2ED9, 0x97E6], [0x2EDA, 0x9875], [0x2EDB, 0x98CE], [0x2EDC, 0x98DE],
  [0x2EDD, 0x98DF], [0x2EDE, 0x2967F], [0x2EDF, 0x98E0], [0x2EE0, 0x9963], [0x2EE1, 0x29810], [0x2EE2, 0x9A6C],
  [0x2EE3, 0x9AA8], [0x2EE4, 0x9B3C], [0x2EE5, 0x9C7C], [0x2EE6, 0x9E1F], [0x2EE7, 0x5364], [0x2EE8, 0x9EA6],
  [0x2EE9, 0x9EC4], [0x2EEA, 0x9EFE], [0x2EEB, 0x6589], [0x2EEC, 0x9F50], [0x2EED, 0x6B6F], [0x2EEE, 0x9F7F],
  [0x2EEF, 0x7ADC], [0x2EF0, 0x9F99], [0x2EF1, 0x9F9C], [0x2EF2, 0x4E80],
]);

/**
 * 归一一个 ToUnicode 目标串（UTF-16BE 的 hex）。
 * 只处理兼容区里的字符，其它原样保留；返回大写 hex。
 * @returns {{hex:string, changed:boolean}}
 */
export function normalizeTargetHex(hex) {
  const up = String(hex).toUpperCase();
  if (!/^[0-9A-F]+$/.test(up) || up.length % 4 !== 0) return { hex: up, changed: false };
  let s = '';
  for (let i = 0; i < up.length; i += 4) s += String.fromCharCode(parseInt(up.slice(i, i + 4), 16));
  let out = '';
  let changed = false;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    let n = ch;
    if (isCompatCodePoint(cp)) {
      const nfkc = ch.normalize('NFKC');
      let cand = nfkc !== ch ? nfkc : ch;
      if (cand === ch && RADICAL_EQUIV.has(cp)) cand = String.fromCodePoint(RADICAL_EQUIV.get(cp));
      // 只有映射到「不含兼容区字符」时才采用，避免把本就有意为之的符号改坏
      if (cand !== ch && [...cand].every((c) => !isCompatCodePoint(c.codePointAt(0)))) {
        n = cand;
        changed = true;
      }
    }
    out += n;
  }
  if (!changed) return { hex: up, changed: false };
  let h = '';
  for (let i = 0; i < out.length; i++) h += out.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  return { hex: h, changed: true };
}

/* ------------------------------ CMap 改写 ------------------------------ */

const PAIR_RE = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;

/**
 * 解析 ToUnicode CMap 文本，把 bfchar / 简单 bfrange 里的兼容字目标归一，
 * 重新输出成规范的 bfchar 块（每块 ≤100 条）；无法安全展开的 bfrange 原样保留。
 * @returns {{text:string, changed:boolean, fixes:Array<{from:string,to:string}>, mapCount:number}}
 */
export function normalizeCmapText(text) {
  const blocks = [];
  let m;

  const reChar = /(\d+)\s+beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = reChar.exec(text))) {
    const entries = [];
    let p;
    PAIR_RE.lastIndex = 0;
    while ((p = PAIR_RE.exec(m[2]))) entries.push([p[1].toUpperCase(), p[2].toUpperCase()]);
    blocks.push({ start: m.index, end: reChar.lastIndex, entries, keep: false });
  }

  const reRange = /(\d+)\s+beginbfrange([\s\S]*?)endbfrange/g;
  const skippedRanges = [];
  while ((m = reRange.exec(text))) {
    const rawLines = m[2].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const entries = [];
    const keptLines = [];
    for (const ln of rawLines) {
      // 逐行解析「连续源码、4 hex 连续目标」；数组型/多字节目标保留原行
      const simple = /^<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]{4})>$/.exec(ln);
      if (simple && simple[1].length === simple[2].length) {
        const s = parseInt(simple[1], 16);
        const e = parseInt(simple[2], 16);
        const d = parseInt(simple[3], 16);
        const w = simple[1].length;
        if (e >= s && e - s <= 0xffff && d + (e - s) <= 0xffff) {
          for (let i = 0; i <= e - s; i++) {
            entries.push([(s + i).toString(16).toUpperCase().padStart(w, '0'), (d + i).toString(16).toUpperCase().padStart(4, '0')]);
          }
          continue;
        }
      }
      keptLines.push(ln);
      skippedRanges.push(ln);
    }
    if (!entries.length) {
      blocks.push({ start: m.index, end: reRange.lastIndex, entries: [], keep: true, keptLines });
    } else {
      blocks.push({ start: m.index, end: reRange.lastIndex, entries, keep: false, keptLines });
    }
  }

  blocks.sort((a, b) => a.start - b.start);

  const mapping = new Map();
  const fixes = new Map();
  let changed = false;
  for (const b of blocks) {
    if (b.keep) continue;
    for (const [src, dst] of b.entries) {
      const n = normalizeTargetHex(dst);
      if (n.changed) {
        changed = true;
        fixes.set(dst, { from: dst, to: n.hex });
      }
      mapping.set(src, n.hex);
    }
  }
  if (!changed) return { text, changed: false, fixes: [], mapCount: mapping.size, skippedRanges };

  // 删掉被重写的块（保留 keep 块与混合 bfrange 中未展开的行），把合并后的 bfchar 块插到 endcmap 之前
  let out = '';
  let pos = 0;
  for (const b of blocks) {
    if (b.keep) continue;
    out += text.slice(pos, b.start);
    if (b.keptLines && b.keptLines.length) {
      out += `${b.keptLines.length} beginbfrange\n${b.keptLines.join('\n')}\nendbfrange`;
    }
    pos = b.end;
  }
  out += text.slice(pos);
  const pairs = [...mapping.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const chunks = [];
  for (let i = 0; i < pairs.length; i += 100) {
    const part = pairs.slice(i, i + 100);
    chunks.push(`${part.length} beginbfchar\n${part.map(([s, d]) => `<${s}> <${d}>`).join('\n')}\nendbfchar`);
  }
  const insert = chunks.join('\n') + '\n';
  const endIdx = out.indexOf('endcmap');
  if (endIdx < 0) return { text, changed: false, fixes: [], mapCount: mapping.size, skippedRanges };
  out = out.slice(0, endIdx) + insert + out.slice(endIdx);
  return { text: out, changed: true, fixes: [...fixes.values()], mapCount: mapping.size, skippedRanges };
}

/* ------------------------------ PDF 结构解析 ------------------------------ */

function readDict(s, start) {
  const open = s.indexOf('<<', start);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < s.length - 1; i++) {
    if (s[i] === '<' && s[i + 1] === '<') { depth++; i++; continue; }
    if (s[i] === '>' && s[i + 1] === '>') {
      depth--;
      i++;
      if (depth === 0) return { start: open, end: i + 1, text: s.slice(open, i + 1) };
    }
  }
  return null;
}

/**
 * 解析经典 xref 表（Chrome/Skia 输出）。不支持 xref 流 / 对象流时返回 null。
 */
function parseXref(s, xrefOff) {
  const head = /^xref\r?\n?/.exec(s.slice(xrefOff));
  if (!head) return null;
  let i = xrefOff + head[0].length;
  const entries = new Map();
  for (let guard = 0; guard < 1e6; guard++) {
    if (s.startsWith('trailer', i)) break;
    const le = s.indexOf('\n', i);
    if (le < 0) return null;
    const hm = /^(\d+)\s+(\d+)\s*$/.exec(s.slice(i, le).replace(/\r$/, ''));
    if (!hm) return null;
    let num = Number(hm[1]);
    const count = Number(hm[2]);
    i = le + 1;
    for (let j = 0; j < count; j++) {
      const e = s.indexOf('\n', i);
      if (e < 0) return null;
      const parts = s.slice(i, e).trim().split(/\s+/);
      i = e + 1;
      if (parts.length === 3 && parts[2] === 'n') entries.set(num, { offset: Number(parts[0]), gen: Number(parts[1]) });
      num++;
    }
  }
  const tr = s.indexOf('trailer', i);
  if (tr < 0) return null;
  const dict = readDict(s, tr + 'trailer'.length);
  if (!dict) return null;
  return { entries, dict: dict.text };
}

/**
 * 修正一个 PDF（Buffer）里所有字体的 ToUnicode 兼容字。
 * @param {Buffer|Uint8Array|string} input
 * @returns {{buffer:Buffer, changed:boolean, maps:number, fixes:Array<{from:string,to:string}>, skipped:string[]}}
 */
export function fixPdfToUnicodeBuffer(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const skipped = [];
  const unchanged = (why) => ({ buffer: buf, changed: false, maps: 0, fixes: [], skipped: why ? [...skipped, why] : skipped });
  const s = buf.toString('latin1');

  const sx = s.lastIndexOf('startxref');
  if (sx < 0) return unchanged('no-startxref');
  const xrefOff = parseInt(s.slice(sx + 9).trim(), 10);
  if (!Number.isFinite(xrefOff) || xrefOff <= 0) return unchanged('bad-startxref');
  const xref = parseXref(s, xrefOff);
  if (!xref) return unchanged('unsupported-xref');
  if (!xref.entries.size) return unchanged('empty-xref');
  if (/\/Prev\s+\d+/.test(xref.dict)) {
    // 增量更新过的 PDF 结构复杂，不动（Chrome 正常不会产生）
    return unchanged('incremental-update');
  }

  // 所有 /ToUnicode 引用指向的对象号
  const toUniNums = new Set();
  let tm;
  const reTU = /\/ToUnicode\s+(\d+)\s+\d+\s+R/g;
  while ((tm = reTU.exec(s))) toUniNums.add(Number(tm[1]));
  if (!toUniNums.size) return unchanged('no-tounicode');

  const sorted = [...xref.entries.entries()]
    .filter(([, v]) => v.offset > 0)
    .sort((a, b) => a[1].offset - b[1].offset);

  const rebuilt = new Map(); // objNum -> new raw text
  const outParts = new Map(); // objNum -> cleaned raw text
  let maps = 0;
  const fixMap = new Map();

  for (let idx = 0; idx < sorted.length; idx++) {
    const [num, info] = sorted[idx];
    const end = idx + 1 < sorted.length ? sorted[idx + 1][1].offset : xrefOff;
    const raw = s.slice(info.offset, end);
    if (!toUniNums.has(num)) {
      outParts.set(num, raw.replace(/\s+$/, '') + '\n');
      continue;
    }

    const om = /^(\d+)\s+(\d+)\s+obj\b/.exec(raw);
    if (!om) { skipped.push(`bad-obj-${num}`); outParts.set(num, raw.replace(/\s+$/, '') + '\n'); continue; }
    const sm = />>\s*stream\r?\n/.exec(raw.slice(om[0].length));
    if (!sm) { skipped.push(`no-stream-${num}`); outParts.set(num, raw.replace(/\s+$/, '') + '\n'); continue; }
    const dictText = raw.slice(om[0].length, om[0].length + sm.index + 2).trim();
    const dataStart = om[0].length + sm.index + sm[0].length;
    const lm = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dictText);
    if (!lm) { skipped.push(`no-length-${num}`); outParts.set(num, raw.replace(/\s+$/, '') + '\n'); continue; }
    const len = Number(lm[1]);
    const streamRaw = raw.slice(dataStart, dataStart + len);

    // 只处理单一 FlateDecode（Chrome 全是这种）
    const filter = (/\/Filter\s*\/(\w+)/.exec(dictText) || [])[1] || (/\/Filter\s*\[\s*\/(\w+)\s*\]/.exec(dictText) || [])[1] || '';
    if (filter && filter !== 'FlateDecode') { skipped.push(`filter-${filter}-${num}`); outParts.set(num, raw.replace(/\s+$/, '') + '\n'); continue; }

    let cmapText;
    try {
      cmapText = (filter === 'FlateDecode'
        ? inflateSync(Buffer.from(streamRaw, 'latin1'))
        : Buffer.from(streamRaw, 'latin1')).toString('latin1');
    } catch (e) {
      skipped.push(`inflate-${num}`);
      outParts.set(num, raw.replace(/\s+$/, '') + '\n');
      continue;
    }

    const res = normalizeCmapText(cmapText);
    if (res.skippedRanges?.length) skipped.push(`bfrange-complex-${num}:${res.skippedRanges.length}`);
    if (!res.changed) {
      outParts.set(num, raw.replace(/\s+$/, '') + '\n');
      continue;
    }
    maps++;
    for (const fx of res.fixes) fixMap.set(`${fx.from}>${fx.to}`, fx);

    const newBytes = Buffer.from(res.text, 'latin1');
    const stored = filter === 'FlateDecode' ? deflateSync(newBytes) : newBytes;
    const newDict = dictText.replace(/\/Length\s+\d+/, `/Length ${stored.length}`);
    const newRaw = Buffer.concat([
      Buffer.from(`${om[1]} ${om[2]} obj\n${newDict}\nstream\n`, 'latin1'),
      stored,
      Buffer.from('\nendstream\nendobj\n', 'latin1'),
    ]).toString('latin1');
    rebuilt.set(num, newRaw);
    outParts.set(num, newRaw);
  }

  if (!maps) return { buffer: buf, changed: false, maps: 0, fixes: [], skipped };

  // 重组文件：header + 所有对象（按原偏移顺序）+ 新 xref + trailer
  let out = s.slice(0, sorted[0][1].offset);
  if (!/\n$/.test(out)) out += '\n';
  const newOffsets = new Map();
  for (const [num, info] of sorted) {
    newOffsets.set(num, { offset: out.length, gen: info.gen });
    let part = outParts.get(num);
    // 非 ToUnicode 对象保持原字节；重建对象已自带结尾换行
    if (!part.endsWith('\n')) part += '\n';
    out += part;
  }
  const xrefOffset = out.length;
  let maxNum = 0;
  for (const [num] of sorted) if (num > maxNum) maxNum = num;
  const size = maxNum + 1;
  let xrefOut = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let n = 1; n < size; n++) {
    const e = newOffsets.get(n);
    xrefOut += e
      ? `${String(e.offset).padStart(10, '0')} ${String(e.gen).padStart(5, '0')} n \n`
      : `0000000000 65535 f \n`;
  }
  let trailer = xref.dict
    .replace(/\/Prev\s+\d+\s*/g, '')
    .replace(/\/Size\s+\d+/, `/Size ${size}`);
  if (!/\/Size\s+\d+/.test(trailer)) trailer = trailer.replace(/^<</, `<</Size ${size}`);
  out += xrefOut + `trailer\n${trailer}\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return { buffer: Buffer.from(out, 'latin1'), changed: true, maps, fixes: [...fixMap.values()], skipped };
}

/** 就地修正一个 PDF 文件；返回修正报告（changed=false 时不会写盘） */
export function fixPdfToUnicodeFile(filePath) {
  const r = fixPdfToUnicodeBuffer(readFileSync(filePath));
  if (r.changed) writeFileSync(filePath, r.buffer);
  const { buffer, ...report } = r;
  return { ...report, file: filePath };
}

/** 探测文本里是否残留兼容区字符（验收/校验用） */
export function findCompatChars(text) {
  const hits = new Map();
  for (const ch of String(text)) {
    const cp = ch.codePointAt(0);
    if (isCompatCodePoint(cp)) hits.set(ch, (hits.get(ch) || 0) + 1);
  }
  return [...hits.entries()].map(([ch, count]) => ({ ch, cp: `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`, count }));
}
