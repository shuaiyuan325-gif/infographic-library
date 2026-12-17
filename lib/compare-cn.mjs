// 覆盖引擎内置结构 compare-binary-horizontal：
// 原版只画两侧 children，分隔符里硬编码英文 Pros / Cons，双方名字（compares 的 label）完全不显示。
// 这里重注册同名结构：顶部加双方名称色块（root.label），中间换成 VS 圆徽，其余排布沿用原版几何（含 flipped 镜像）。
// 依赖：@antv/infographic 固定 0.2.20（package.json 精确版本）；registerStructure 未从包根导出，按绝对路径导入。
import { Group, Text, Rect, Ellipse, jsx, jsxs, getElementBounds } from '@antv/infographic';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HEADER_H = 34;
const HEADER_GAP = 10;
const DIVIDER_D = 46;
const TITLE_GAP = 20;

function luminance(hex) {
  let h = String(hex || '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const inkOn = (fill, bg) => (luminance(fill) > 0.55 ? '#1A1A1A' : '#FFFFFF');

function headerPill({ label, x, y, w, color, bg }) {
  if (!label) return null;
  const textColor = inkOn(color, bg);
  return jsxs(Group, {
    children: [
      jsx(Rect, { x, y, width: w, height: HEADER_H, rx: HEADER_H / 2, ry: HEADER_H / 2, fill: color }),
      jsx(Text, {
        x, y, width: w, height: HEADER_H,
        alignHorizontal: 'center', alignVertical: 'middle',
        fontSize: 15, fontWeight: 'bold', fill: textColor,
        children: label,
      }),
    ],
  });
}

function vsBadge({ cx, cy, bg, color }) {
  const x = cx - DIVIDER_D / 2;
  const y = cy - DIVIDER_D / 2;
  return jsxs(Group, {
    children: [
      jsx(Ellipse, { x, y, width: DIVIDER_D, height: DIVIDER_D, fill: color }),
      jsx(Text, {
        x, y, width: DIVIDER_D, height: DIVIDER_D,
        alignHorizontal: 'center', alignVertical: 'middle',
        fontSize: 15, fontWeight: 'bold', fill: inkOn(color, bg),
        children: 'VS',
      }),
    ],
  });
}

export function CompareBinaryHorizontalCn(props) {
  const { Title, Item, data, options, gap = 20, groupGap = 20, flipped = true } = props;
  const { title, desc, items = [] } = data || {};
  const titleEl = Title ? jsx(Title, { title, desc }) : null;
  const titleBounds = titleEl ? getElementBounds(titleEl) : { width: 0, height: 0 };
  if (!items.length) return jsx(Group, { children: titleEl });

  const themeConfig = options?.themeConfig || {};
  const bg = themeConfig.colorBg || '#FFFFFF';
  const palette = themeConfig.palette || [];
  const primary = themeConfig.colorPrimary || '#1F3A5F';
  const leftColor = palette[0] || primary;
  const rightColor = palette[1] || primary;

  const leftRoot = items[0] || {};
  const rightRoot = items[1] || {};
  const leftChildren = leftRoot.children || [];
  const rightChildren = rightRoot.children || [];
  const hasHeader = !!(leftRoot.label || rightRoot.label);

  const sample = leftChildren[0] || rightChildren[0] || {};
  const itemBounds = getElementBounds(jsx(Item, { indexes: [0, 0], data, datum: sample }));
  const itemW = itemBounds.width;
  const itemH = itemBounds.height;

  const maxChildren = Math.max(leftChildren.length, rightChildren.length);
  const itemsHeight = maxChildren > 0 ? maxChildren * (itemH + gap) - gap : 0;
  const headerBlock = hasHeader ? HEADER_H + HEADER_GAP : 0;
  const bodyW = itemW * 2 + groupGap * 2 + DIVIDER_D;
  const bodyH = headerBlock + itemsHeight;

  const leftX = 0;
  const dividerX = itemW + groupGap;
  const rightX = dividerX + DIVIDER_D + groupGap;

  const body = [];
  if (hasHeader) {
    const lp = headerPill({ label: leftRoot.label, x: leftX, y: 0, w: itemW, color: leftColor, bg });
    const rp = headerPill({ label: rightRoot.label, x: rightX, y: 0, w: itemW, color: rightColor, bg });
    if (lp) body.push(lp);
    if (rp) body.push(rp);
  }

  const leftPos = flipped ? 'flipped' : 'normal';
  const rightPos = flipped ? 'normal' : 'flipped';
  leftChildren.forEach((child, i) => {
    body.push(jsx(Item, {
      indexes: [0, i], datum: child, data,
      x: leftX, y: headerBlock + i * (itemH + gap),
      positionH: leftPos, positionV: 'middle',
    }));
  });
  rightChildren.forEach((child, i) => {
    body.push(jsx(Item, {
      indexes: [1, i], datum: child, data,
      x: rightX, y: headerBlock + i * (itemH + gap),
      positionH: rightPos, positionV: 'middle',
    }));
  });

  const cx = dividerX + DIVIDER_D / 2;
  const cy = headerBlock + itemsHeight / 2;
  body.push(vsBadge({ cx, cy, bg, color: primary }));

  const contentW = Math.max(bodyW, titleBounds.width);
  const bodyX = (contentW - bodyW) / 2;
  const titleX = (contentW - titleBounds.width) / 2;
  const bodyY = titleBounds.height + (titleEl ? TITLE_GAP : 0);

  const children = [];
  if (titleEl) children.push(jsx(Title, { title, desc, x: titleX, y: 0 }));
  children.push(jsx(Group, { x: bodyX, y: bodyY, children: body }));
  return jsxs(Group, { children });
}

let installed = false;
/** 注册覆盖结构（幂等）。必须在首次 renderToString 之前调用；render.mjs 会自动调用。 */
export async function installCompareCn() {
  if (installed) return;
  const regPath = join(ROOT, 'node_modules/@antv/infographic/esm/designs/structures/registry.js');
  const reg = await import(pathToFileURL(regPath).href);
  reg.registerStructure('compare-binary-horizontal', {
    component: CompareBinaryHorizontalCn,
    composites: ['title', 'item'],
  });
  installed = true;
}
