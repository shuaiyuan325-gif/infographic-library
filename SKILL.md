---
name: infographic-library
description: 信息图库——按数据与表达意图，从 276 个结构化信息图模板（7 个家族：统计图/顺序/对比/层级/关系/四象限/并列）中选型、配配色、补口径脚注，导出可编辑 SVG/PNG/PDF/PPTX（支持标准 16:9 汇报页版心与原生可改文本框）；也支持把一段汇报稿和多组数据编排成主图+辅图。不负责自由插画、照片级设计稿和散点/双轴等高阶统计图。
---

# 信息图库（infographic-library）

本地运行的结构化信息图生产线，零联网、无 API key。模块细节与维护命令见 `references/architecture.md`，DSL 语法见 `references/dsl-syntax.md`。

## 什么时候用 / 不用

- **适用**：把结构化数据、对比条件、流程步骤、层级拆解、四象限、关系图做成汇报配图，并导出 SVG / PNG / PDF / PPTX。
- **不适用**：精确统计图（散点、误差条、箱线、双轴、对数轴，需改用 ECharts）、自由插画、交互式看板。

## 数据安全与脱敏（先看再做）

工具链全程本地运行，但对话本身经过模型。未公开报价、预算、合同条款、客户名单**不要原文贴进对话**：
- 金额改区间或指数，主体名改代号（方案 A / 方案 B），具体条款只留维度与档位；
- 真实口径脚注可在本地用 `--footnote` / `--footnote-json` 补齐；对外交付加 `--require-footnote` 卡住缺来源/时间的图。

## 四步标准工作流

### 第 1 步：确认配色（或场景配置）

首次出图前先问配色来源，不要替用户拍板：

```bash
node scripts/ig.mjs palette ask          # 输出三选一选项：自备 / 配色库 / 沿用默认
node scripts/ig.mjs profile list         # 或直接选用已配好的场景包（corp-report / external-pitch / social-card）
```

- 自备模板/色值：`--palette-from <pptx/docx/xlsx/html/svg>` 或 `--palette-colors "#1F3A5F,#C8553D"`
- 配色库 13 套：`--palette <id>`（预览 `out/palettes.html`）；长期切换用 `palette use <id>`
- 换文档字体：`node scripts/ig.mjs font <字体.ttf|otf|ttc> [--bold <粗体>] --write`

### 第 2 步：确定意图与准备输入

| intent | 家族 | 适用场景 |
|---|---|---|
| `compare` | compare | 双方逐条对照、SWOT |
| `trend` | chart | 时间序列趋势（时间点 ≥ 4 选折线） |
| `composition` | chart | 构成/占比（类别 ≤ 7 选饼/环图，> 7 选柱图） |
| `ranking` / `distribution` | chart | 排序比较、分档分布（词频设 `words:true` 选词云） |
| `conversion` / `steps` / `process` / `timeline` | sequence | 转化漏斗、步骤、工序流程、时间线 |
| `hierarchy` | hierarchy | 树状拆解、分类、组织结构 |
| `relation` | relation | 多主体连线关系（nodes + relations） |
| `quadrant` | compare | 二维四象限（恰好 4 项） |
| `list` | list | 3–6 条并列要点；逐项增减设 `incremental:true` 选瀑布 |

**输入格式（三种任选其一）**：
1. **结构化 JSON（推荐）**：写 `kind`（`series/compare/list/sequence/tree/relation`）+ `items/sides/root/nodes`，自动生成 DSL、推断 `intent/shape/expectText`；
2. **CSV / Markdown 表格**：直接传 `.csv` 或 `.md` 表格文件给 `make`，自动解析转图；
3. **原始 DSL JSON**：含 `data` 文本块（格式见 `references/dsl-syntax.md`）。

**口径脚注（标准步骤）**：尽量写结构化对象 `{ source, period, definition?, note? }`；交付门禁加 `--require-footnote`（严格检查来源 + 时间）。

### 第 3 步：选型、密度体检与预览

```bash
# 单图生成（自动做选型、信息密度检查、脚注后处理、渲染校验）
node scripts/ig.mjs make <input.json|table.csv|table.md> [--only <id>] [--profile corp-report] [--require-footnote]

# 一次渲染 Top1 + 2 个备选并排对比，方便用户挑选
node scripts/ig.mjs preview <input.json> [--only <id>] [--out out]

# 强制指定模板
node scripts/ig.mjs make <input.json> --template <模板ID>

# 多图编排（一段汇报稿 + 多数据集 → 1 主图 + N 辅图 + 讲稿对应表）
node scripts/ig.mjs compose <brief.json> [--export] [--max-charts 3]
```

- 选型结果必须向用户说明「为什么选它，以及为什么排除备选」。
- 若终端提示 `density-high`（条目过多或单条字数超建议上限），先帮用户精简文案或改用 `compose` 拆图，不要硬塞。
- 用户否掉某个模板时，记入否决日志（不直接手改规则）：
  `node scripts/ig.mjs veto add --case <id> --reason "太长" --picked <改选模板ID>`；累计后 `veto apply --since 30d`。

### 第 4 步：导出交付

```bash
# 导出 .text.svg / .png / .pdf / .pptx（默认自适应尺寸）
node scripts/ig.mjs export out/case-A.svg --out out/export

# 导出标准 16:9 汇报页 PPTX（预留页标题与页脚安全区，直接粘贴进公司 PPT 母版）
node scripts/ig.mjs export out/case-A.svg --out out/export --slide-layout 16:9

# 一步生成 + 导出
node scripts/ig.mjs make test/cases.json --only A --export --slide-layout 16:9
```

## 常用命令速查

```bash
node scripts/ig.mjs --help          # 查看全部子命令
node scripts/ig.mjs icon lookup 合同 # 查本地图标关键词
node scripts/ig.mjs score           # 查看 30 条黄金评测集跑分
npm run test:all                    # 全量验收（改代码或规则后必跑）
```
