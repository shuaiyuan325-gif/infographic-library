# 信息图库 · Infographic Library

> 按数据与表达意图自动选型、补口径脚注，导出可编辑 SVG / PNG / PDF / 16:9 PPTX —— 一套本地运行的结构化信息图生产线。

[![version](https://img.shields.io/badge/version-1.0.0-blue.svg)](package.json) ![templates](https://img.shields.io/badge/templates-276-green.svg) ![tests](https://img.shields.io/badge/tests-12%20suites%20passing-brightgreen.svg) ![node](https://img.shields.io/badge/node-%3E%3D18-orange.svg) [![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## 三条短特性

| 特性 | 解决什么 | 入口 |
|---|---|---|
| **意图选型 + 并排对比** | 276 个模板按意图与数据形态硬否决 + 打分；支持结构化 JSON / CSV / Markdown 表格直接输入，一次生成 Top3 模板并排对比页 | `scripts/ig.mjs make / preview` · [模板检索页](out/catalog.html) |
| **口径脚注 + 前置/后置校验** | 出图前检查文字密度；自动补来源/时间/定义脚注，拦截数值丢失、`NaN` 几何、对比度不足（WCAG AA 4.5:1）与文字溢出 | `lib/density.mjs` · `lib/footnote.mjs` · `lib/validate.mjs` |
| **多格式导出 + 场景配置** | 导出可编辑 SVG、PNG、文字可搜 PDF、原生文本框 PPTX（支持标准 16:9 汇报页安全版心）；支持多图编排与多套场景配置包 | `scripts/ig.mjs export / compose / profile` |

## 30 秒快速开始

```bash
git clone https://github.com/shuaiyuan325-gif/infographic-library.git
cd infographic-library
npm install
node scripts/ig.mjs palette ask                                        # 选配色来源（自备 / 配色库 / 默认）
node scripts/ig.mjs preview test/cases.json --only A                   # → out/preview-A.html（Top3 并排对比）
node scripts/ig.mjs make test/cases.json --only A --profile corp-report --export  # → SVG + PNG + PDF + 16:9 PPTX
```

首条用例为中性示例「两个方案的合作条件对照」，全仓库不含未公开业务数据。

## 示例输出

### 主示例 · 方案对照（含口径脚注）

<p align="center">
  <img src="out/gallery/compare/case-A.png" width="460" alt="方案对照示例（两方案合作条件对照 + 口径脚注）">
</p>

<details>
<summary>点开查看上图自动生成的口径脚注内容</summary>

`数据来源：内部商务条款对比表（2026-11 版本）｜统计时间：2026-11-01 至 2026-12-15。指标定义：基础资金为首年最低保证金额、金额含税；两方案口径不同，只逐条读数、不做加减｜备注：收益比例按净销售额计`

</details>

### 模板库：7 个家族 / 276 个模板

按画幅方向分组展示（所有样例图已按同比例统一尺寸与边框，保证对齐清晰）：

**横向版式（3 个家族）**

<table>
  <tr>
    <td align="center" valign="top" width="33.3%">
      <b>层级 / 树（112 个）</b><br><br>
      <img src="out/gallery/hierarchy/case-E.png" width="100%" alt="层级树示例"><br>
      <sub>树图 ×100 · 思维导图 ×10 · 组织结构 ×2<br>分类 / 从属 / 拆解</sub>
    </td>
    <td align="center" valign="top" width="33.3%">
      <b>并列要点（29 个）</b><br><br>
      <img src="out/gallery/list/case-H.png" width="100%" alt="网格列表示例"><br>
      <sub>网格 ×9 · 行 ×5 · 金字塔 ×3 · 分栏 ×3<br>清单 / 优劣势 / 瀑布增减</sub>
    </td>
    <td align="center" valign="top" width="33.3%">
      <b>统计图（11 个）</b><br><br>
      <img src="out/gallery/chart/case-D.png" width="100%" alt="柱状图示例"><br>
      <sub>饼图 ×6 · 词云 ×2 · 柱/条/折线各 ×1<br>占比 / 词频 / 趋势 / 分布</sub>
    </td>
  </tr>
</table>

**纵向版式（4 个家族）**

<table>
  <tr>
    <td align="center" valign="top" width="25%">
      <b>对比（20 个）</b><br><br>
      <img src="out/gallery/compare/case-A.png" width="100%" alt="两方案对比示例"><br>
      <sub>双项对比 ×12 · 层级对比 ×3<br>两方案对照 / SWOT</sub>
    </td>
    <td align="center" valign="top" width="25%">
      <b>四象限（3 个）</b><br><br>
      <img src="out/gallery/quadrant/case-G.png" width="100%" alt="四象限示例"><br>
      <sub>象限图 ×3<br>优先级 / 定位 / 二维分类</sub>
    </td>
    <td align="center" valign="top" width="25%">
      <b>顺序 / 流程（83 个）</b><br><br>
      <img src="out/gallery/sequence/case-S.png" width="100%" alt="时间线示例"><br>
      <sub>交互 ×36 · 路线图 ×7 · 时间线 ×5<br>阶段 / 漏斗 / 步骤</sub>
    </td>
    <td align="center" valign="top" width="25%">
      <b>关系 / 网络（18 个）</b><br><br>
      <img src="out/gallery/relation/case-F.png" width="100%" alt="DAG 流程示例"><br>
      <sub>DAG 流程 ×14 · 环形 ×2 · 网络 ×2<br>依赖 / 流向 / 协作网络</sub>
    </td>
  </tr>
</table>

> 选型由 `lib/select.mjs` 自动完成，无需手记模板 ID；完整 276 个模板支持中文关键词交互筛选，见 [模板检索页](out/catalog.html)。

### 单图、多图与验收产物

| 产物 | 内容说明 |
|---|---|
| [用例 A · 方案对照](out/case-A.html) | 两方案双侧对比 + 顶部双方名称胶囊 + 口径脚注 |
| [用例 G · 四象限定位](out/case-G.html) | 四象限结构 + 长脚注自动折行 |
| [多图编排示例](out/compose-promo-review/index.html) | 一段汇报稿 → 1 主图 + 1 辅图 + [讲稿对应表](out/compose-promo-review/correspondence.md) |
| [30 条回归报告](out/cases.html) · [跑分](out/score.txt) | 13 个意图 Top1 30/30、Top3 30/30、渲染 30/30、脚注 30/30 |
| [布局体检报告](out/layout-check/report.txt) | 7 个真实 PDF 用例 + 长标题溢出负向校验 |

### 配色库：13 套（含 WCAG AA 对比度读数）

<p align="center">
  <img src="out/gallery/palettes.png" width="640" alt="13 套配色色卡">
</p>

| 配色 | 主色 / 底色 | 色数 | 适用场景 |
|---|---|---|---|
| [报告 · 深蓝砖红（默认）](out/palettes.html) | `#1F3A5F` / `#FFFFFF` | 4 | 商务汇报默认，稳重 |
| [报告 · 墨青琥珀](out/palettes.html) | `#16242C` / `#FFFFFF` | 5 | 现代、数据色分明 |
| [报告 · 莫兰迪灰调](out/palettes.html) | `#5C6B73` / `#FFFFFF` | 5 | 对内汇报、柔和低饱和 |
| [Okabe–Ito 色盲友好](out/palettes.html) | `#0072B2` / `#FFFFFF` | 8 | 学术 / 无障碍默认 |
| [IBM 色盲安全](out/palettes.html) | `#785EF0` / `#FFFFFF` | 5 | 类别少、投影可辨 |
| [Tableau 10](out/palettes.html) | `#4E79A7` / `#FFFFFF` | 10 | 通用耐看 |
| [AntV 品牌色](out/palettes.html) | `#1783FF` / `#FFFFFF` | 11 | 引擎默认；主色偏浅（3.67:1），正文建议换深色 |
| [2022 长春花蓝](out/palettes.html) | `#6667AB` / `#FFFFFF` | 5 | 趋势 / 结构类 |
| [2023 非凡洋红](out/palettes.html) | `#BB2649` / `#FFFFFF` | 5 | 结论页 / 重点页 |
| [2024 柔和桃](out/palettes.html) | `#B4532F` / `#FFFFFF` | 5 | 温暖、亲和 |
| [2025 摩卡慕斯](out/palettes.html) | `#6B4A3A` / `#FFFFFF` | 5 | 品牌 / 对外提案 |
| [2026 云上舞白](out/palettes.html) | `#2B2A26` / `#F0EEE9` | 5 | 近白底 + 墨黑字 |
| [2026 变革青](out/palettes.html) | `#2F6364` / `#FFFFFF` | 5 | 青绿主调，替代深蓝 |

> 主色与 11.5px 脚注均按 WCAG AA `4.5:1` 校验；12/13 套全部达标，AntV 品牌色已在 [palettes.html](out/palettes.html) 标红。切换配色用 `node scripts/ig.mjs palette use <id>`，切换完整场景包用 `--profile corp-report | external-pitch | social-card`。

## 安装

- **Node.js ≥ 18 + npm**：`npm install` 会精确锁定 `@antv/infographic@0.2.20`、`pptxgenjs@4.0.1` 等依赖。
- **Chrome / Edge**（可选）：导出 PNG / PDF / PPTX 底图时需要；可用环境变量 `CHROME_PATH` 指定路径。
- **Python 3 + `pdfplumber` / `Pillow`**（可选）：仅运行 PDF 文本与布局体检脚本时需要。
- **字体**：默认使用内置字体度量，无需配置；换文档字体用 `node scripts/ig.mjs font <字体.ttf> --write`。
- **零联网本地运行**：渲染、图标（本地内联 Lucide）、字体、校验、导出均在本机完成，无需 API key。脱敏规范见 [SKILL.md](SKILL.md#数据安全与脱敏先看再做)。

## 目录结构

```text
.
├── SKILL.md / CHECKLIST.md     Agent 操作手册（精简版）与任务清单
├── style.json                  全局默认风格：配色 / 脚注 / 字体
├── profiles/                   场景配置包（corp-report / external-pitch / social-card）
├── lib/                        选型、密度检查、输入解析、预览、渲染、脚注、校验、配色、导出、PPTX、跑分
├── scripts/                    统一入口 ig.mjs 与各子命令脚本
├── test/                       30 条黄金用例 + 12 项验收脚本
├── references/                 DSL 语法速查（dsl-syntax.md）与架构参考（architecture.md）
├── logs/                       本地否决日志（按需生成，仓库不附带真实记录）
├── out/gallery/                统一尺寸的 7 家族样例图 + 13 套配色色卡
└── out/                        示例 HTML / SVG 与回归报告（PNG/PDF/PPTX 按需导出）
```

## 文档索引

| 文档 | 内容 |
|---|---|
| [SKILL.md](SKILL.md) | 精简版工作流：配色、意图、输入格式、预览、导出与脱敏红线 |
| [references/dsl-syntax.md](references/dsl-syntax.md) | DSL 语法与本地图标关键词 |
| [references/architecture.md](references/architecture.md) | 目录架构、内部实现约定与维护命令 |
| [CHECKLIST.md](CHECKLIST.md) | 已完成项、优先级与明确不做的边界 |
| [out/catalog.html](out/catalog.html) | 276 个模板的中文检索页 |
| [out/palettes.html](out/palettes.html) | 13 套配色样张与对比度读数 |
| [out/cases.html](out/cases.html) / [out/score.txt](out/score.txt) | 30 条用例回归报告 / 黄金评测集跑分 |
| [out/compose-promo-review/correspondence.md](out/compose-promo-review/correspondence.md) | 多图编排的讲稿—图元素对应表 |

## License

MIT © 2026 shuaiyuan325-gif。详见 [LICENSE](LICENSE)。模板注册表来自 `@antv/infographic`（MIT），图标来自 Lucide（ISC）。
