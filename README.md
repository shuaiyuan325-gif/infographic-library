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

![方案对照示例](out/case-A.svg)

- [用例 A 预览](out/case-A.html) · [多图编排示例](out/compose-promo-review/index.html)
- [模板检索页](out/catalog.html) · [配色库样张](out/palettes.html)
- [30 条回归报告](out/cases.html) · [黄金评测集跑分](out/score.txt) · [布局体检报告](out/layout-check/report.txt)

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
└── out/                      示例与报告（文本产物随仓库提供；PNG/PDF/PPTX 由命令生成）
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
