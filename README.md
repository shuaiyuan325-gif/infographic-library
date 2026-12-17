# 信息图库 · Infographic Library

> 按数据与表达意图选型，自动补口径脚注，导出可编辑 SVG / PNG / PDF / PPTX —— 一套本地运行的结构化信息图生产线。

[![version](https://img.shields.io/badge/version-1.0.0-blue.svg)](package.json) ![templates](https://img.shields.io/badge/templates-276-green.svg) ![tests](https://img.shields.io/badge/tests-200%2B%20passing-brightgreen.svg) ![node](https://img.shields.io/badge/node-%3E%3D18-orange.svg) [![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## 三条短特性

| 特性 | 解决什么 | 入口 |
|---|---|---|
| **意图驱动选型** | 276 个模板按意图与数据形态硬否决 + 打分，给出 Top1、2 个备选和逐条否决理由 | `lib/select.mjs` · [模板检索页](out/catalog.html) |
| **口径脚注 + 全链路校验** | 数据来源 / 时间 / 定义自动上图；数值丢失、`NaN`、对比度不足、文字溢出都会被拦下 | `lib/footnote.mjs` · `lib/validate.mjs` |
| **多格式导出与多图编排** | 一次生成可编辑 SVG、PNG、PDF、PPTX；一段汇报稿可拆成 1 主图 + N 辅图并附讲稿对应表 | `lib/export.mjs` · `lib/compose.mjs` |

## 30 秒快速开始

```bash
git clone https://github.com/shuaiyuan325-gif/infographic-library.git
cd infographic-library
npm install
node scripts/palette.mjs ask                       # 先选配色来源（自备 / 配色库 / 沿用默认）
node scripts/make.mjs test/cases.json --only A     # → out/case-A.svg + out/case-A.html
node scripts/export.mjs out/case-A.svg --out out/export   # → .text.svg + .png + .pdf + .pptx
```

首条用例是中性示例「两个方案的合作条件对照」；所有示例不含未公开业务数据。

## 示例输出

![方案对照示例（两方案合作条件对照 + 口径脚注）](out/case-A.svg)

<details>
<summary>点开查看 SVG 源码渲染的脚注与配色细节</summary>

上图脚注示例：`数据来源：内部商务条款对比表（2026-11 版本）｜统计时间：2026-11-01 至 2026-12-15。指标定义：基础资金为首年最低保证金额、金额含税；两方案口径不同，只逐条读数、不做加减｜备注：收益比例按净销售额计`

</details>

### 单图产出

| 产物 | 看什么 |
|---|---|
| [用例 A · 方案对照](out/case-A.html) | 两方案对比 + 顶部双方名称胶囊 + 口径脚注 |
| [用例 G · 流程时序](out/case-G.html) | 顺序流程类结构 + 长脚注换行 |
| [多图编排示例](out/compose-promo-review/index.html) | 一段汇报稿 → 1 主图 + 2 辅图 + [讲稿对应表](out/compose-promo-review/correspondence.md) |
| [模板检索页](out/catalog.html) | 276 个模板全量列表，中文关键词 / 家族 / 数值 / 方向筛选 |

### 模板库：7 个家族 / 276 个模板

每个家族一张真实渲染样例（中性示例数据）：

<table>
<tr>
<td align="center" width="33%"><b>层级 / 树 · 112</b><br><img src="out/gallery/hierarchy/case-E.png" alt="层级树示例"><br><sub>树图 ×100、思维导图 ×10、组织结构 ×2 · 分类/从属/拆解</sub></td>
<td align="center" width="33%"><b>顺序 / 流程 · 83</b><br><img src="out/gallery/sequence/case-S.png" alt="时间线示例"><br><sub>19 种结构：交互 ×36、路线图 ×7、之字 ×6、时间线 ×5 等 · 阶段/漏斗/步骤</sub></td>
<td align="center" width="33%"><b>并列要点 · 29</b><br><img src="out/gallery/list/case-H.png" alt="网格列表示例"><br><sub>网格 ×9、行 ×5、金字塔 ×3、分栏 ×3 · 清单/优劣势/要素</sub></td>
</tr>
<tr>
<td align="center"><b>对比 · 20</b><br><img src="out/gallery/compare/case-A.png" alt="两方案对比示例"><br><sub>双项对比 ×12、层级对比 ×3、四象限 ×3 · 两方案/SWOT</sub></td>
<td align="center"><b>关系 / 网络 · 18</b><br><img src="out/gallery/relation/case-F.png" alt="DAG 流程示例"><br><sub>DAG 流程 ×14、环形 ×2、网络 ×2 · 依赖/流向/网络</sub></td>
<td align="center"><b>统计图 · 11</b><br><img src="out/gallery/chart/case-D.png" alt="柱状图示例"><br><sub>饼图 ×6、词云 ×2、柱/条/折线各 ×1 · 占比/词频/趋势</sub></td>
</tr>
<tr>
<td align="center"><b>四象限 · 3</b><br><img src="out/gallery/quadrant/case-G.png" alt="四象限示例"><br><sub>象限图 ×3 · 优先级/定位/二维分类</sub></td>
<td colspan="2" align="left" valign="middle">模板 id 形如 <code>sequence-funnel-…</code> / <code>hierarchy-tree-…</code>；选型由 <code>lib/select.mjs</code> 按意图与数据形态自动完成，无需手记 id。每族 276 个模板的完整清单与中文关键词见 <a href="out/catalog.html">模板检索页</a>（本地打开可交互筛选）。</td>
</tr>
</table>

### 配色库：13 套（含对比度读数）

![13 套配色色卡](out/gallery/palettes.png)

| 配色 | 主色 / 底色 | 色数 | 适合 |
|---|---|---|---|
| [报告 · 深蓝砖红（默认）](out/palettes.html) | `#1F3A5F` / `#FFFFFF` | 4 | 商务汇报默认，稳重 |
| [报告 · 墨青琥珀](out/palettes.html) | `#16242C` / `#FFFFFF` | 5 | 现代、数据色分明 |
| [报告 · 莫兰迪灰调](out/palettes.html) | `#5C6B73` / `#FFFFFF` | 5 | 对内、审美向 |
| [Okabe–Ito 色盲友好](out/palettes.html) | `#0072B2` / `#FFFFFF` | 8 | 学术 / 无障碍默认 |
| [IBM 色盲安全](out/palettes.html) | `#785EF0` / `#FFFFFF` | 5 | 类别少、投影可辨 |
| [Tableau 10](out/palettes.html) | `#4E79A7` / `#FFFFFF` | 10 | 通用耐看 |
| [AntV 品牌色](out/palettes.html) | `#1783FF` / `#FFFFFF` | 11 | 引擎默认；主色偏浅（3.67:1），正文请换深色 |
| [2022 长春花蓝](out/palettes.html) | `#6667AB` / `#FFFFFF` | 5 | 趋势 / 结构类 |
| [2023 非凡洋红](out/palettes.html) | `#BB2649` / `#FFFFFF` | 5 | 结论页 / 重点页 |
| [2024 柔和桃](out/palettes.html) | `#B4532F` / `#FFFFFF` | 5 | 温暖、亲和 |
| [2025 摩卡慕斯](out/palettes.html) | `#6B4A3A` / `#FFFFFF` | 5 | 品牌 / 对外提案 |
| [2026 云上舞白](out/palettes.html) | `#2B2A26` / `#F0EEE9` | 5 | 近白底 + 墨黑字 |
| [2026 变革青](out/palettes.html) | `#2F6364` / `#FFFFFF` | 5 | 青绿主调，替代深蓝 |

> 每套配色在 [palettes.html](out/palettes.html) 都有真实样张 + 主色/脚注/数据色的对比度读数；12/13 达标，AntV 品牌色主色偏浅已标红。切换：`node scripts/palette.mjs use <id>`；自定义色用 `node scripts/palette.mjs custom`。

### 验收报告

- [30 条回归报告](out/cases.html) · [黄金评测集跑分](out/score.txt)（Top1 30/30、Top3 30/30、渲染 30/30、脚注 30/30）
- [布局体检报告](out/layout-check/report.txt)（7 用例 + 长标题负向）

## 安装

- **Node.js ≥ 18 + npm**；`npm install` 会精确锁定 `@antv/infographic@0.2.20`、`pptxgenjs@4.0.1` 等依赖。
- **Chrome / Edge**（可选，导出 PNG / PDF / PPTX 底图时需要）；可用 `CHROME_PATH` 指定可执行文件。
- **Python 3 + `pdfplumber` / `Pillow`**（可选，仅 PDF 文本与布局验收脚本需要）。
- **字体**：默认使用内置字体度量，无需配置；换文档字体用 `node scripts/register-font.mjs <字体.ttf> --write`。
- 渲染、校验、导出均在本机完成，图标为内联 Lucide，不需要 API key、不联网取字体或图标。敏感数据脱敏建议见 [SKILL.md](SKILL.md#数据安全与脱敏p3-3先看再做)。

## 目录结构

```text
.
├── SKILL.md / CHECKLIST.md   工作流与任务清单（含明确不做的边界）
├── style.json                唯一风格入口：配色 / 脚注 / 字体
├── lib/                      选型、渲染、脚注、校验、配色、图标、字体、导出、PPTX、跑分
├── scripts/                  make / palette / compose / export / veto-log / score / build-* CLI
├── test/                     30 条黄金用例 + 各层验收脚本
├── references/dsl-syntax.md  DSL 语法速查
├── logs/                     否决日志（本地生成，不随仓库附带真实记录）
├── out/gallery/              7 家族样例图 + 13 套配色色卡（随仓库提供，README 内嵌可见）
└── out/                      其余示例与报告（文本产物随仓库；PNG/PDF/PPTX 由命令生成）
```

## 文档索引

| 文档 | 内容 |
|---|---|
| [SKILL.md](SKILL.md) | 完整工作流：意图、选型、配色、DSL、脚注、导出、维护与坑 |
| [references/dsl-syntax.md](references/dsl-syntax.md) | DSL 语法与图标关键词 |
| [CHECKLIST.md](CHECKLIST.md) | 已完成项、优先级与边界 |
| [out/catalog.html](out/catalog.html) | 276 个模板的中文检索页 |
| [out/palettes.html](out/palettes.html) | 13 套配色与对比度读数 |
| [out/cases.html](out/cases.html) / [out/score.txt](out/score.txt) | 回归报告 / 黄金评测集跑分 |
| [out/compose-promo-review/correspondence.md](out/compose-promo-review/correspondence.md) | 多图编排的讲稿—图元素对应表 |

## License

MIT © 2026 shuaiyuan325-gif。详见 [LICENSE](LICENSE)。模板注册表来自 `@antv/infographic`（MIT），图标来自 Lucide（ISC）。
