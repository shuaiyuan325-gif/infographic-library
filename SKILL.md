---
name: infographic-library
description: 信息图库——按用户的数据和想表达的意图，从 276 个结构化信息图模板（7 个家族：归属/顺序/对比/层级/关系/四象限/并列）中选型、按配色库或用户自备配色出图、自动附口径脚注，并导出 SVG/PNG/PDF/PPTX（PPTX 文字是原生可改的文本框）；也能把「一段汇报稿 + 多组数据」编排成 1 主图 + N 辅图并输出讲稿—图元素对应表。当用户要把一组数据或一段话做成信息图、问某一页汇报该用什么图、要切换/提取配色、或提到「信息图库」时使用。不负责自由插画、照片级设计稿和高阶统计图（散点/误差条/双轴，需另接 ECharts）。
---

# 信息图库（infographic-library）

一套「意图 → 选模板 → 填数据 → 配色 → 渲染 → 校验 → 导出」的结构化信息图生产线。模板目录由 `@antv/infographic@0.2.20`（MIT，**精确锁版本**）的注册表自动产出：**276 个模板 / 7 个家族 / 约 40 种结构**，不需要自己画版式。`compare-binary-horizontal` 结构由 `lib/compare-cn.mjs` 覆盖（显示对比双方名称 + 中间 `VS` 徽，替代原版英文 `Pros`/`Cons`）。

## 目录结构

```
infographic-library/
├── SKILL.md                 本文件
├── CHECKLIST.md             任务清单（已完成 / 待优化 P1–P3 / 明确不做）
├── style.json               唯一风格入口：paletteMode(preset|custom) + paletteId/custom + footnote + 字体字段
├── lib/
│   ├── catalog.json         276 条模板目录（自动生成，别手改）
│   ├── catalog-page.mjs     目录检索页生成（纯函数）：中文关键词 / 过滤 / 静态 HTML + 内联筛选脚本
│   ├── palettes.json        13 套配色库（引擎 / 年度色趋势 / 无障碍 / 报告风，逐条带 source 出处）
│   ├── palettes.mjs         resolveStyle() / styleFromFile() / styleFromColors() / paletteQuestion() / contrast() / contrastAudit()（对比度体检）
│   ├── extract-palette.mjs  从模板文件提取配色（pptx/docx/xlsx 读 theme1.xml；html/css/svg 按频次）
│   ├── icons.json           2522 个 Lucide 图标（内联 SVG）+ 480 个业务词别名（自动生成，别手改）
│   ├── icon-aliases.json    业务词 → Lucide 名（中文/同义词，人工维护；改完 npm run build-icons）
│   ├── icons.mjs            本地图标加载器（注册进引擎，替代远程检索）+ resolveIcon/searchIcons
│   ├── fonts.mjs            自定义字体：registerStyleFont()（measury 度量注册）+ fontFaceCss()（导出内嵌）
│   ├── font-metrics/        字体度量 JSON（register-font.mjs 生成，按本机字体分文件；空 = 用内置字体）
│   ├── select.mjs           选型规则（意图→家族→硬否决→打分；意图首选序/数据形态偏好；叠加否决日志权重）
│   ├── veto-log.mjs         否决日志与权重闭环：原因归一 / JSONL 读写 / 窗口统计 / 建议权重 / loadWeights
│   ├── weights.json         否决日志聚合出的扣分/加分（apply 生成；空 = 不干预选型）
│   ├── compose.mjs          多图编排规划（纯函数）：拆句/抽 claim·evidence·caveat/数据集→DSL/匹配/对应表
│   ├── render.mjs           DSL 拼装 + 渲染 + 输出 HTML/SVG（自动装图标加载器与 compare 覆盖结构）
│   ├── compare-cn.mjs       覆盖 compare-binary-horizontal：双方名称色块 + VS 徽（替代 Pros/Cons）
│   ├── validate.mjs         渲染后校验（数值丢失、数据键、文字存在性、脚注、占位图标）
│   ├── footnote.mjs         口径脚注标准后处理（加高 viewBox + 分隔线 + 真 <text> 自动折行）
│   ├── export.mjs           foreignObject→真 <text>（foToText）+ Chrome headless 出 PNG/PDF
│   ├── pdf-text.mjs         PDF ToUnicode 兼容字修正：康熙部首/兼容表意字 → 标准汉字（改 CMap，不动字形）
│   ├── pptx.mjs             SVG→PPTX：文字→原生文本框（累计 <g transform> 定位）+ 去文字高倍底图；一页=一张图
│   └── score.mjs            黄金评测集跑分（纯函数）：Top1 命中 / Top3 召回 / 渲染成功 / 脚注完整
├── scripts/
│   ├── palette.mjs          配色 CLI：ask / list / show / use / custom / extract / current
│   ├── icon.mjs             图标 CLI：lookup <词…> / search <词> / stats
│   ├── register-font.mjs    字体 CLI：<字体.ttf|otf|ttc> [--bold <粗体>] [--family 名] [--wght 400] [--write] / --show / --reset
│   ├── make.mjs             单用例：选型→渲染→脚注→校验→写文件（--palette* / --style 覆盖 / --require-footnote / --export）
│   ├── compose.mjs          多图编排 CLI：brief → 逐图 makeCase → index.html / correspondence.md / plan.json
│   ├── footnote.mjs         脚注独立 CLI：给已有 SVG 追加/补脚注
│   ├── veto-log.mjs         否决日志 CLI：add / list / stats / suggest / apply / reset / reasons
│   ├── score.mjs            黄金评测集跑分 CLI：读 cases-result.json（或 --run 重跑）→ score.json / score.txt
│   ├── export.mjs           CLI：<svg> → <name>.text.svg + <name>.png + <name>.pdf + <name>.pptx（--no-pptx / --no-pdf-fix 可关）
│   ├── fix-pdf.mjs          修已有 PDF 的 ToUnicode 兼容字（就地；--dry-run / --json）
│   ├── build-palettes-page.mjs  配色库预览页 out/palettes.html（每套含真实样张 + 对比度读数/标红）
│   ├── build-icons.mjs      从 lucide-static tarball 重建 lib/icons.json（--offline 只重算别名）
│   └── build-catalog.mjs    重新从注册表生成 catalog.json，并刷新检索页 out/catalog.html
├── test/
│   ├── cases.json           30 条回归用例 / 13 个意图（均带脚注；expect.family + expect.chosen 锁 Top1）
│   ├── run-cases.mjs        全量回归 + 出报告页 out/cases.html
│   ├── brief-example.json   多图编排示例输入：150 字级汇报稿 + 2 个数据集（compare + conversion）
│   ├── check-compose.mjs    编排层验收：2 图 + 对应表 / 单图 / 超 maxCharts / 原始 DSL / 脚注告警
│   ├── check-icons.mjs      图标层验收：断网渲染 / 业务词抽样 / 未收录占位告警
│   ├── check-font.mjs       字体层验收：度量注册 / 无告警 / 导出内嵌字体 / 未注册报错
│   ├── check-export.mjs     对 A/C/E/F/G 导出并生成「原始渲染」对照图
│   ├── check-pptx.mjs       PPTX 验收：A/E/J/O 解压 OOXML 校验原生文本框/底图/备注/无 NaN（78 项）
│   ├── check-veto.mjs       否决日志验收：原因归一 / 窗口统计 / 权重翻转选型 / reset 回归不退化 / CLI
│   ├── check-pdftext.mjs    PDF 兼容字验收：原始 PDF 有部首码位 → 修复后 0 兼容字、可搜「基础资金」、幂等/CLI
│   ├── check-catalog.mjs    目录检索页验收：中文关键词 / 过滤语义 / 276 行静态表 / 转义 / 产物同步
│   ├── check-contrast.mjs   对比度验收：WCAG 公式 / 13 套读数（antv 标红）/ 深底脚注反色 / makeCase contrast-low / 页面同步
│   ├── check-layout.py      布局体检（P2-7）：pdfplumber 文字层 bbox vs viewBox → 溢出/贴边/压脚注/互相遮挡/缺行；--self-test 自检 + 长标题负向
│   ├── check-score.mjs      跑分验收（P3-2）：四项指标/未命中/目标线 / 黄金集完整性 / 真实 30 条 / CLI 正负向（52 项）
│   └── compare_export.py    PIL 像素对比 + pdfplumber 读 PDF 文本/越界检查
├── logs/
│   └── veto-log.jsonl       用户否决记录（add 自动创建；JSONL，每月复盘的数据源）
└── out/                     产物（*.svg / *.text.svg / *.png / *.pdf / *.html / 报告 / score.json·score.txt）
```

## 什么时候用

- 用户给了一组数字或一段结论，要「做成信息图」「做一页汇报的图」→ 走本流程。
- 用户问「对比用哪种图」「流程怎么画」「层级怎么拆」「四象限怎么摆」→ 已有意图，走选型 + 出图。
- 用户要「按我的文档风格出图」或给了 PPT/DOCX/HTML 模板 → 走配色（extract → custom）后出图。
- 用户要能改的图、要进 PPT / 打印 → 走导出层（`.text.svg` / `.png` / `.pdf`）。

**不适用**（明确告诉用户，别硬做）：
- 需要**精确统计图**（散点、箱线、误差条、双轴、对数轴）——本库 `chart-*` 只有 11 个基础图，结论是「换个工具」或「仅作示意版式」。
- 自由插画 / 海报 / 照片级设计稿。
- 需要 HTML 交互、动态数据看板的网页应用。

## 数据安全与脱敏（P3-3，先看再做）

**工具链全程本地**：渲染/校验/脚注/导出（PNG·PDF 用本机 Chrome·PPTX）/目录页/配色页都不联网——图标是内联 Lucide（`lib/icons.json`，不走远程检索）、字体读本地文件、页面是纯静态 HTML。**但对话本身经过模型**：未公开的报价、预算、收益比例、未公开合同条款、个人信息、客户名单**不要原文贴进对话**。

```text
能脱敏就先脱敏再给（数值关系不变，图照样成立）：
  绝对金额      → 区间 / 指数（"1200 万 / 900 万" → 指数 100 / 75，或"100–150 万"）
  主体名称      → 代号（方案 A / 方案 B、合作方 X；图上的双方名称本来就要写成真实代号而非 P1/P2）
  具体条款      → 只留比较维度与档位（"有无基础 / 阶梯档数 / 是否独占"），删金额与具体比例
  统计时间/来源 → 可保留到「2026 Q4 / 内部评审版」，真值在本地脚注补
```

- 必须分析原文时：只在**本机离线环境**处理，或把原文抽成「字段名 + 档位」后再进对话；不要为了出图把整份合同/报价单粘进来。
- 真实脚注可以**不出现在对话里**：在本地 `case.footnote` / `scripts/footnote.mjs --source --period --definition` 直接补；对外交付用 `--require-footnote` 卡住缺 source/period 的图。
- 输出落盘只在本机 `out/`（或 `--out <独立目录>`）；给外部看之前先想清楚这批文件里有没有未脱敏真值（真值脚注、原始 `case-*.json`、`logs/`）。
- 真值日志（`logs/veto-log.jsonl`）也只写模板 id 与原因，不要写合同条款原文。

## 工作流（照这个顺序做）

### 0. 收输入：还缺什么就问，不要猜口径

**★ 创建前必须先问配色来源（不要默认替用户定）**：

```bash
node scripts/palette.mjs ask     # 输出固定的三选一问题载荷（question / options / current / library）
```

把 `options` 转成一次提问，让用户选：

| key | 用户答什么 | 你做什么 |
|---|---|---|
| `template` | 「我提供配色」——给 PPT/Word/Excel/HTML/CSS/SVG 文件，或给几个 #hex | 当次生效：`make.mjs … --palette-from <文件>` 或 `--palette-colors "#aa,#bb,#cc"`；要长期沿用再 `palette.mjs extract <文件> --write` / `custom --colors …` |
| `library` | 「从库里选」——可在 `out/palettes.html` 看 13 套样张 | 当次生效：`make.mjs … --palette <id>`；要长期沿用再 `palette.mjs use <id>` |
| `keep` | 「用当前默认」 | 什么都不做（读 `style.json` 现值） |

> 用户说「不用问我，直接用默认」→ 记下来，后续默认走 `keep`，不再每次问。用户没答前别先渲染完再补问。

其余必须问清（缺了就用默认并在交付时说明）：
1. **数据**：数值、单位、时间范围、口径（占比还是绝对值）。
2. **意图**：见下一节的意图表。一个意图出一张图；一页有两个意图 → 拆两张或主图+辅图（用 §2.5 编排层跑 `scripts/compose.mjs`）。
3. **是否必须显示数值**：`mustShowValue`。为 true 时选型会自动排除不渲染 `value` 的模板。
4. **方向偏好**（可选）：`prefer: "landscape" | "portrait"`。
5. **口径脚注**：时间、来源、定义、备注。**这是标准步骤，不是可选项**：拿到后写进 case 的 `footnote` 字段（或 `--footnote`），渲染时会自动加在图底部；用户没给时要主动问一句「数据来源 / 统计时间 / 指标定义」，至少把 `source` + `period` 补上。
6. **字体（可选，问一句）**：默认用内置 Alibaba PuHuiTi；用户要「像我的文档」就给字体文件（TTF/OTF/TTC，最好带粗体）：
   `node scripts/register-font.mjs <字体文件> [--bold <粗体文件>] --write` → 渲染自动注册度量，PNG/PDF 内嵌字体。别只写字体名（会报错/截断）。

### 1. 判定意图（`intent`）

| intent | 家族 | 什么时候用 |
|---|---|---|
| `compare` | compare | 双方逐条对照、正反对峙（口径可不同，不做加减） |
| `trend` | chart | 一个数值序列随时间变化（时间点 ≥ 4） |
| `composition` | chart | 构成 / 占比（类别 ≤ 7 才轮得到饼图） |
| `ranking` / `distribution` | chart | 排序比较、分布（目前 chart 族模板有限） |
| `conversion` / `steps` / `process` / `timeline` | sequence | 阶段、步骤、转化漏斗、路线图 |
| `hierarchy` | hierarchy | 从属、拆解、分类 |
| `relation` | relation | 节点之间有多条连线 |
| `quadrant` | quadrant | 两维度交叉、恰好 4 项 |
| `list` | list | 3–6 条同级要点，无先后无层级 |

### 2. 选模板

```bash
node scripts/make.mjs <case.json> --only <id> [--palette <id>] [--export] [--out out]
node test/run-cases.mjs        # 全量回归
```
输出会给出：`family → chosen → alternatives（2 个）→ vetoedCount`；回归里每条用例还带 `expect.family + expect.chosen`，实际 Top1 与期望不符 → 校验报 `selection-drift`（改规则若属有意，确认后同步更新用例的 `expect`）。
**必须把「为什么选它 / 为什么没选那几个」用一句人话带给用户**（规则在 `lib/select.mjs`，改规则只改那里）。
族内优先级不只是预算表：`PREF_INTENT` 把意图钉到对的结构（timeline→`sequence-timeline*`、steps→`sequence-steps*`、process→snake/zigzag/steps）；数据形态 `PREF_SHAPE.incremental` → 瀑布（`list-waterfall-*`）；多根对比（SWOT，非 twoSides）→ `PREF_MULTI`（`compare-swot`）；`PREF_VALUE` 只列真正渲染 value 的模板。

`shape` 字段对照：`n` 项数、`mustShowValue`、`twoSides`、`quadrant`、`relations`、`timePoints`、`negative`、`words`、`incremental`、`noIcon`。用不上的留空。

**看全量 / 换模板 → `out/catalog.html`（P2-5）**：`npm run build-catalog` 会同时产出 `lib/catalog.json` 和检索页 `out/catalog.html`。页面把 276 个模板全量静态列出，可按 7 张家族卡筛选、搜中文词（漏斗 / 饼图 / 时间线 / 四象限 / VS…）、按「仅支持数值 / 隐藏已弃用 / 方向 lr·tb」过滤；每行标出结构 / 数据键 / 条目组件 / 中文关键词 / 参考用例（链接到 `case-<id>.html`）。**想强制某个模板**：`node scripts/make.mjs test/cases.json --only A --template <模板ID>`（仍会校验字段/数值/文字是否真的出现在图上）。筛选状态写进地址栏（`?q=漏斗&family=sequence&val=1`），可直接分享/收藏。

用户否掉某次选型时不要顺手改规则：先记否决日志（§2.6），按原话归一原因；累计 ≥2 条再 `apply` 成权重并重跑回归。

### 2.5 多图编排：一段汇报稿 + 多组数据 → 1 主 + N 辅 + 讲稿对应表（P2-1）

**什么时候用**：用户给的是一段汇报稿/讲稿（2 句以上，含结论 + 数字证据 + 口径提醒）且涉及两块以上数据；要「一页里 1 主图 + 1~2 辅图」或「第几句对应图上哪块」。不要再手工拆成多次 `make.mjs`。示例输入见 `test/brief-example.json`。

```bash
node scripts/compose.mjs test/brief-example.json              # → out/compose-promo-review/
node scripts/compose.mjs <brief.json> --export                # 加导出 text.svg/PNG/PDF
# 可选：--max-charts 3 | --palette <id> --palette-from <文件> --palette-colors "#aa,#bb" | --style <style.json> | --require-footnote | --plan-only
```

brief JSON（`datasets` 里每项是一张图的候选数据，支持两种写法）：

```json
{
  "id": "plan-review",
  "title": "2026 年某方案联合推广项目：合作条件与线索转化复盘",
  "text": "2026 年某方案联合推广项目整体好于预期，核心看合作条件与线索转化两端。合作条件上，方案 A 基础资金 1200 万、收益比例 8%，方案 B 基础资金 900 万、收益比例 11%。双方口径不同，只逐条读数、不做加减。线索转化上，初步接触 120 条，经意向函 48 条、条款清单 22 条，最终签约 3 条。",
  "footnote": { "source": "内部项目周报与 CRM 线索记录", "period": "2026-01 至 2026-11", "definition": "…" },
  "datasets": [
    {
      "id": "license", "title": "两个方案的合作条件对照", "desc": "只逐条读数，不做加减",
      "kind": "compare", "intent": "compare",
      "keywords": ["合作条件", "基础资金", "收益比例", "逐条读数", "不做加减"],
      "sides": [
        { "label": "方案 A", "icon": "briefcase", "children": [
          { "label": "基础资金", "value": "1200万", "icon": "coins" },
          { "label": "收益比例", "value": "8%", "icon": "percent" }
        ] },
        { "label": "方案 B", "icon": "star", "children": [ /* … */ ] }
      ]
    },
    {
      "id": "funnel", "title": "联合推广线索转化：从接触到签约",
      "kind": "sequence", "intent": "conversion", "keywords": ["线索转化", "初步接触", "意向函", "签约"],
      "items": [ { "label": "初步接触", "value": "120", "icon": "phone" }, { "label": "意向函", "value": "48", "icon": "mail" } ]
    }
  ]
}
```

- **数据集写法**：A) 结构化 `kind` + 字段——`series`（`items/values`）、`compare`（`sides`；4 个无 children 的 side + 标题含象限/横纵轴 → quadrant）、`list`（`items`）、`sequence`（`items`，可 `order`）、`tree`（`root` 递归 children）、`relation`（`nodes` + `relations:[{from,to,label}]`）；B) 直接给现成 `dsl`（以 `data` 开头的数据块，只取 `data` 段）。`intent` 可省略，按 `kind`/数据形态/标题推断（时间标签≥4→trend、标题含构成/占比→composition、tree→hierarchy、relation→relation）。`keywords` 写讲稿里真会出现的业务词（专有名词/指标/口径句用词），匹配靠它 + 数据集标题 + 图上的标签与数值。
- **自动做的事**：拆句（按 `。！？；` 与换行）→ 每句对每个数据集打分（关键词/名称/标签/数值命中）→ 判角色：`claim` 结论（首句或结论提示句）、`evidence` 证据（命中数据集或有数字）、`caveat` 口径（口径/仅/不含/不可比/预估等且无数字或未命中数据）、`background` → 选图：证据/结论命中的数据集为候选、按权重排；**结论句命中的数据集当主图**，其余按权重当辅图；默认最多 3 张（1 主 + 2 辅），只命中 1 个 → 单图足够；超出的进 `dropped` 并告警 `charts-capped`；讲稿完全匹配不到任何数据集 → 按数据集顺序兜底 + 告警 `evidence-unmapped`。
- **每张图**：自动生成 `intent` + `shape`（`n` / `mustShowValue` / `twoSides` / `quadrant` / `relations` / 数值 `values`）+ `expectText`（标签）→ 调同一个 `makeCase`（同一份 style/字体/脚注/校验/图标层），选型与备选照常输出。
- **口径句（caveat）与脚注**：brief 或 dataset 的 `footnote` 缺 `note` 且 caveat 句命中该数据集 → 自动把 caveat 写进**该图**脚注 `note`；caveat 句没命中任何数据集 → 并入共用该 brief 脚注的图；脚注是纯字符串或已有 note 时不覆盖，由对应表提示「未上图，建议补 note」。脚注体检（P2-2）照常：缺 `source/period` 告警，`--require-footnote` 校验不通过。
- **产物（`out/compose-<brief.id>/`）**：`index.html` 编排页（主图/辅图卡片 + **讲稿—图元素对应表** + 口径提示 + 告警 + 各格式链接）、`correspondence.md`（对应表：每句 → 角色 → 图 → 图上元素，如 `「基础资金」= 1200万`）、`plan.json`（机读）、`case-<chartId>.svg/.html`；`--export` 额外产出 `.text.svg/.png/.pdf`。
- **验收**：`npm run test:compose`（`test/check-compose.mjs`：150 字级汇报稿自动出 2 张图 + 对应表、单图、超 `maxCharts`、原始 DSL、缺脚注/必填）。示例产物 `node scripts/compose.mjs test/brief-example.json --export`。

### 2.6 用户否掉选型时怎么记（P1-4 否决日志 & 权重闭环）

**触发**：用户说「这个模板不行 / 换一个 / 太长 / 太花 / 不如原图 / 结构不对」——不要当场改 `select.mjs`，先把这次否决记下来，让权重从真实使用里长出来。

```bash
node scripts/veto-log.mjs add --case A --reason "太长" --picked compare-binary-horizontal-badge-card-vs --note "用户原话：字太多，看不清重点"
node scripts/veto-log.mjs add --case AA --reason "太花" --chosen <当时选的模板id>   # 手动指定被否的模板
node scripts/veto-log.mjs list --since 30d
node scripts/veto-log.mjs stats --since 30d        # 按原因/意图/模板统计 + 建议
node scripts/veto-log.mjs suggest --since 30d      # 看会生成什么权重（不写）
node scripts/veto-log.mjs apply --since 30d --dry-run
node scripts/veto-log.mjs apply --since 30d        # → lib/weights.json
node scripts/veto-log.mjs reset                    # 回基线
node scripts/veto-log.mjs reasons                  # 可用原因码/中文别名
```

- **记什么**：`logs/veto-log.jsonl` 每行一条 `{id, ts, case, intent, family, chosen, reason, reasonLabel, reasonRaw, note, picked, user}`。`--case` 自动带出用例的 intent/shape 和**当前选中的模板**（`--chosen` 可覆盖）；`--reason` 写中文原话即可（太长/太挤、太花、太素、不如原图、太复杂、太空、结构不对 会归一成 code；不认识的按原话记录）；`--picked` 写用户改选了哪个模板；`--note` 留原话。
- **多久复盘**：连续记录 ≥2 周后（或同类原因累计 ≥2 条）跑 `stats` / `apply`。默认规则：**同模板被否 ≥2 次 → 扣分（每次 10，上限 40）；用户主动改选 ≥2 次 → 加分（每次 8，上限 24）**；`--min / --penalty-per / --max-penalty / --boost-per / --max-boost` 可调；`--since 30d` 只看近 30 天（窗口外不计）。`apply` 确定性重算（同一份日志重复 apply 幂等），`reset` 一键回基线。
- **权重怎么生效**：`lib/select.mjs` 在族内优先级打分后叠加 `weightFor()`（`lib/weights.json` 的 `penalties / boosts`），`chosen.why` 写「否决日志扣分 −N / 加分 +N」；**不改 `VETO` / `PREF_*` 表**，文件为空时行为与纯规则完全一致。
- **结构性原因要落规则**：`stats` 对 `结构不对` 给 `[待加硬否决]` 提示——在 `lib/select.mjs` 的 `VETO` 加硬否决（带人话 reason），并补 1 条带 `expect.family / expect.chosen` 的用例。
- **改完必跑回归**：`npm test`。若报 `selection-drift` 且 `msg` 提示「否决日志权重生效」：确认是共识 → 更新对应用例的 `expect.chosen`（或把权重背后的偏好写进 `PREF_*`），不是 → `veto-log.mjs reset`。验收：`node test/check-veto.mjs`（56 项：原因归一 / 跨 15 天窗口 / apply 幂等 / 权重翻转 Top1 / makeCase drift / reset 后 30 条选型回到基线 / CLI 全链路）。

### 3. 配色（创建时询问 + 两套来源 + 自定义）

| 场景 | 做法 |
|---|---|
| 创建时先问 | `node scripts/palette.mjs ask` → 按用户答复走下一行三选一 |
| 没指定且用户选「沿用默认」 | 用 `style.json` 当前值（默认 `report-navy-brick`） |
| 从配色库挑 | 当次：`make.mjs … --palette <id>`；长期：`node scripts/palette.mjs use <id>` |
| 用户给 PPT/DOCX/XLSX/HTML/CSS/SVG 模板 | 当次：`make.mjs … --palette-from <文件>`；长期：`node scripts/palette.mjs extract <文件> --write` |
| 用户只给几个色值 | 当次：`make.mjs … --palette-colors "#1F3A5F,#C8553D,#E8B84B"`；长期：`palette.mjs custom --colors "…" --primary … --bg … --name …` |
| 换回上次保存的自定义 | `node scripts/palette.mjs use custom` |

- 配色库在 `lib/palettes.json`：`antv`（引擎内置）、2022–2026 年度色（Pantone Very Peri / Viva Magenta / Peach Fuzz / Mocha Mousse / Cloud Dancer + WGSN Transformative Teal）、`okabe-ito` / `ibm-colorblind` / `tableau10`（无障碍/学术）、`report-navy-brick` / `report-ink-teal` / `report-morandi`（报告风）。每条都有 `source` 出处，别编新色值不带出处。
- 预览全部：`node scripts/build-palettes-page.mjs` → `out/palettes.html`（每套配一张真实样张 + 对比度读数）。
- **对比度校验（P2-6，`lib/palettes.mjs` 的 `contrast(hex1,hex2)` / `contrastAudit()`）**：主色（正文/标题）vs 底色 **≥ 4.5:1**、脚注灰 vs 底色 **≥ 3:1** 为硬指标；数据色（图形/色块）vs 底色 < 3:1 仅提示（靠标签/描边补偿）。深底自动按 `darkColor #C3CAD2` 算脚注。13 套里 **12 套达标**，`antv` 主色 `#1783FF` 白底仅 **3.67:1** → `palettes.html` 标红、`palette.mjs list/show` 标 `!`/读数、`makeCase` 生成前告警 `⚠ contrast-low`（不拦渲染；`--palette okabe-ito` 等可换）。`palette.mjs list` 主色后括号即对比度；`show <id>` 输出 `_contrast` 明细；`use/custom/extract --write` 会即时打印读数与不达标提示。验收：`node test/check-contrast.mjs`（38 项）。
- `style.json` 是唯一入口：`paletteMode=preset` 时按 `paletteId` 查 `palettes.json`；`paletteMode=custom` 时用 `custom.palette/primary/bg`；`use custom` 可切回上次保存的自定义配色。
- 年度色若过浅（如 Peach Fuzz #FFBE98、Cloud Dancer #F0EEE9），`primary` 已取深色阶或墨黑保证文字对比，`bg` 可用浅色当画布；别把浅色设成 primary。

### 4. 写 data 块（DSL）

按家族选主数据键，**只能用一个**：

| 家族 | 主数据键 |
|---|---|
| chart | `values` |
| list | `lists` |
| sequence | `sequences`（`sequence-interaction-*` 另加 `relations`） |
| compare / quadrant | `compares` |
| hierarchy | `root`（`hierarchy-structure` 例外：`items`） |
| relation | `nodes` + `relations` |

完整语法与示例见 `references/dsl-syntax.md`。四条最容易错：
- `icon` 必须**换行 + 缩进**写（`- label X\n  icon Y`），一行内联会被解析成 label 的一部分；
- `icon` 的值是**本地关键词**（中文业务词或 Lucide 名）：`icon 合作资金` → `coins`、`icon 增长` → `trending-up`、`icon star` → `star`。选词前可查：`node scripts/icon.mjs lookup <词>` / `search <词>`；写了未收录的词会出虚线占位图标并被校验报 `icon-miss`（不要交付占位图，换词或补 `lib/icon-aliases.json` 后 `npm run build-icons`）；
- `palette` 是裸色值，不要引号逗号；
- 条目下每一项都要有 `label`，`children` 的每项都写成 `- label ...` 对象。

### 5. 渲染与校验

`make.mjs` 自动完成：`infographic <template>` + `theme`（来自 style.json 解析后的配色） + `data` 块 → `renderToString` → SVG → **脚注后处理**。
- 不要传 `width/height` 指望锁画布——引擎按内容自适应，固定 16:9 靠外层容器。
- **自定义字体**（`style.json` 的 `fontFamily` 非空）：`makeCase` 渲染前自动 `registerStyleFont()`（从 `style.json.fontMetrics` 读 `lib/font-metrics/*.json` 注册进 measury；缺度量直接报错指路 `register-font.mjs`）。`fontFamily` 为空 = 用内置 Alibaba PuHuiTi。见 §7。
- 输出 `out/case-<id>.svg`（文字是 foreignObject，脚注已是真 `<text>`）+ `out/case-<id>.html`（自包含预览；自定义字体时注入 `@font-face`，≤12MB 内嵌 base64，更大用 file:// 链接）。

#### 口径脚注（标准后处理，`lib/footnote.mjs`）

口径脚注 = 图下方那行小字，回答「数从哪来、怎么算、算的是谁」：**数据来源 / 统计时间 / 指标定义 / 备注**（类似 reference + 口径说明，不是配图说明）。

**写进 case 的 `footnote` 字段（推荐）或 `--footnote "文本"` / `--footnote-json <file>`，`make.mjs` 自动执行：**

```json
"footnote": {
  "source": "内部结算表（2026-11 版本）",
  "period": "2026Q1–2026Q4",
  "definition": "基础资金为当季确认收入，含税、不含收益",
  "note": "两方案口径不同，只逐条读数、不做加减"
}
```

- 也接受中文键（来源 / 时间 / 定义 / 备注 / 说明）、`lines: [...]`、或一个纯字符串（可含换行）；四个字段按「标签：值」用 ` ｜ ` 串成一段。
- 后处理做四件事：读 viewBox → 画布加高 `gap+padTop+行数×行高+padBottom` → 加分隔线 → 追加 `<g id="ig-footnote">` 真 `<text>`（**不是 foreignObject**，导出三格式自动带上）。
- 折行走 `wrapFootnote()`：字段标签（`指标定义：`）不拆、分隔符 `｜` 不落行首、行尾分隔符直接丢。
- 样式/标签用词全在 `style.json.footnote`（字号 11.5 / 行高 1.45 / 颜色 / 分隔线色 / 标签词）；**深色底自动切 `darkColor` / `darkRule`**。
- 已有 SVG 想补脚注：`node scripts/footnote.mjs out/case-A.svg --source "…" --period "…" --definition "…" --note "…" [--out …] [--html]`；不想让 `make` 自动加用 `--no-footnote`。
- **缺脚注的图不要直接对外交付**：用户没给就主动问「来源 / 时间 / 口径」，至少补 `source` + `period`。
- **脚注必填提醒（P2-2，自动）**：`makeCase` 每次都会跑 `footnoteAudit()` 并给出 `warnings`——没写脚注 → `⚠ footnote-gap`（缺口径脚注）；写了但交付最低要求 `source + period` 不齐 → `⚠ footnote-partial`（列出缺哪些字段，文本脚注/`lines` 视为已填）。CLI 把告警打到 stderr 并在 JSON 输出 `footnoteAudit{fields,missing,okForDelivery}` + `warnings`；回归报告 `out/cases.html` 卡片显示告警数/内容。**对外交付或批量验收加 `--require-footnote`**：告警升级为校验不通过 `footnote-required`（`ok:false`）；`--no-footnote` 只用于明确不要脚注的测试图。

#### 校验（必做，别跳过）

`lib/validate.mjs` 检查：SVG 存在、有 viewBox、**无 `NaN` 几何**（`svg-nan`：chart-* 的 value 必须传纯数字，`38%` 会算成 NaN，柱/标签直接消失或堆到左上角；单位写到 desc）、data 块含该模板主数据键、`mustShowValue` 时模板支持 value、**期望文字（数值+关键标签）是否真出现在图上**、**给了 footnote 时 `ig-footnote` 存在且每个字段文字都真的在图上**（折行/分隔符已归一化，不会误报）、**图标关键词是否全部命中本地库**（有未收录词 → `icon-miss`，说明用了占位图标）。`makeCase` 同时核对用例的 `expect.family / expect.chosen`（不等报 `selection-drift`）。**配色对比度**在渲染前由 `contrastAudit()` 体检（主色/底 < 4.5 或 脚注/底 < 3 → 告警 `contrast-low`，不阻渲染，详见 §3）。回归 **30/30** 通过才算改完规则。
- 对比类（`compare-binary-horizontal-*`）已由 `lib/compare-cn.mjs` 覆盖结构：**左右双方名称（compares 根的 label）显示为顶部色块**（palette[0]/[1]），中间是 `VS` 圆徽；原版硬编码的 `Pros`/`Cons` 不再出现。数据里**必须给两个根的 label 起成真实双方名字**（如「方案 A / 方案 B」→ 应写「方案 C / 方案 D」）。

#### 黄金评测集自动跑分（P3-2）

`test/cases.json` 就是黄金评测集：30 条用例 / 13 个意图，每条锁 `expect.family` + `expect.chosen`。`npm test`（`test/run-cases.mjs`）跑完自动折算四项指标，写 `out/score.json`（逐条记录 + 未命中 + 按意图统计）与 `out/score.txt`（人读摘要），`out/cases.html` 顶栏同步显示。**任一指标低于目标线或任一条用例失败 → 退出码 1**。

| 指标 | 口径 | 目标线 |
|---|---|---|
| Top1 命中率 | `chosen === expect.chosen`（分母 = 锁了黄金模板的用例） | 100% |
| Top3 召回 | 黄金模板落在 `chosen` + 2 个备选之内（漂移但不至于丢） | 100% |
| 渲染成功率 | 有选中模板且无「非选型类」校验 issue（`selection-drift` / `expect-family` 只由 Top1/Top3 反映，不算渲染失败） | 100% |
| 脚注完整率 | 脚注行数 ≥ 1 且 `footnoteAudit.okForDelivery`（`source + period` 齐） | 100% |

```bash
node scripts/score.mjs                  # 读 out/cases-result.json → 打印四项 + 写 out/score.json / score.txt
node scripts/score.mjs --run            # 强制重跑 30 条用例再算分（不写 SVG；或 npm run score -- --run）
node scripts/score.mjs --from <json>    # 用指定结果文件；--json 只打 JSON；--out <dir> 换输出目录
node test/check-score.mjs               # 跑分验收（52 项：单条判定 / 混合指标 / 未命中 / 空集与未锁 / 黄金集完整性 / CLI 正负向）
```

- 改规则/改权重后：先 `npm test` 看 `out/score.txt` 与 `out/score.json` 的 `misses.{top1,top3,render,footnote}`；漂移确认合理再改 `test/cases.json` 的 `expect`（保持每条都锁、30 条不删）。
- 判定/目标线/文本格式在 `lib/score.mjs`（`GOLD_TARGETS`、`evaluateRow()`、`scoreRows()`、`formatScore()`、`toResultRow()`）；改完跑 `npm run test:score`。
- 想把门槛暂时放宽（例如实验性改规则）：`scoreRows(rows, { top1: 0.9, ... })`（默认四项都是 1.0）；正式验收不要放宽。

### 6. 导出（可编辑 / 打印 / 进 PPT）

```bash
node scripts/export.mjs out/case-A.svg --out out/export        # → case-A.text.svg + .png + .pdf + .pptx（--no-pptx 可关）
node scripts/make.mjs test/cases.json --only A --export        # 一步到位（同样出 4 种）
node scripts/compose.mjs test/brief-example.json --export      # 编排的多张图同时导出；PPTX 备注页自动写该图的讲稿句
node test/check-export.mjs && python test/compare_export.py out/export   # 导出验收（像素对比 + PDF 文本）
node test/check-pptx.mjs                                        # PPTX 验收（OOXML：原生文本框/底图/备注/无 NaN）
node test/check-pdftext.mjs                                     # PDF 兼容字验收（pdfplumber：0 兼容字、可搜「基础资金」）
python test/check-layout.py                                     # 布局体检（7 用例：溢出/贴边/压脚注/叠字；长标题负向）
python test/check-layout.py --audit out/export --svg-dir out    # 只体检已有 PDF 目录（不导出）
node scripts/score.mjs                                          # 黄金评测集跑分（读 out/cases-result.json；--run 重跑 30 条）
node test/check-score.mjs                                       # 跑分验收（52 项：指标判定 / 黄金集 / CLI）
```

产物：
- **`<name>.text.svg`**：`foToText()` 把所有 `<foreignObject>`+HTML span 换成真 `<text>`（保留 x/y、fill、font-size、font-weight、text-anchor，按 `text-align` 对齐、按 `width` 估算折行用 `<tspan>`）；`leftover=0`、无 warning 才算成功。可在 Figma/Illustrator/Inkscape 里改字；文本仍是文字对象。
- **`<name>.png`**：Chrome headless 截图，默认 `--force-device-scale-factor=2`（2x）。尺寸 = viewBox × 2。
- **`<name>.pdf`**：Chrome headless 打印，单页、页面尺寸 = viewBox × 0.75pt（96dpi→72pt），文字可选可搜。
- **`<name>.pptx`（P2-3，混合方案，`lib/pptx.mjs`）**：**一页 = 一张图**，页面尺寸按图宽高比（横图宽 13.333 in、竖图高 7.5 in）。
- **布局体检（P2-7，`test/check-layout.py`）**：不靠自解析 SVG，而是用 `pdfplumber` 读导出 PDF 的文字层 bbox（页面 = viewBox × 0.75pt），逐词核对：出画布（`text-overflow`）、距页边 < 6pt（`edge-margin`）、正文底边贴/越过脚注分隔线（`body-crosses-divider`）、脚注区缺行/多字/压线/过低、两文字框重叠（>1pt 且 ≥12% 面积，`text-overlap`）、页面比例 ≠ viewBox（`page-aspect`）、文字层为空（`no-text`）。7 个用例（A/C/E/F/G/J/O）导出 PDF 后全部通过（最小留白 L15/T16.1/R18.1/B11.8pt、脚注行全齐、正文到分隔线间隙 ≥ 32pt、0 重叠）；负向用例（固定画布塞超长标题）能报出越界 3.5pt。**默认跑验收会自动导出缺失/过期的 PDF 到 `out/layout-check/`**（`--refresh` 强制重导；`--audit <目录>` 查已有 PDF；`--json` 出结构化结果；`--self-test` 12 项判定逻辑自检）。注意：只覆盖 PDF 文字层，图形/图标与文字的遮挡仍靠 PNG 目检 + PPTX OOXML 验收。
  - **文字全部是 PowerPoint 原生文本框**（`txBox="1"`）：每个 `<text>` 转成一个文本框，累计祖先 `<g transform="translate()">` 得绝对位置；保留字号/颜色/粗体/斜体/字距/对齐/基线（`dominant-baseline=central` 的胶囊文字用 `valign=middle` 垂直居中），`foToText` 折出来的 `<tspan>` 多行放在同一文本框里（改字时一起改）。
  - **图形/图标/色块/脚注分隔线是 3x 底图**（去掉 `<text>` 后的 SVG 用 Chrome 渲染）：视觉与 PNG 一致，但不可在 PPT 里逐块改。要改形状/配色 → 回 `make.mjs` 重渲染。
  - 字体：文本框用 `style.json.fontFamily`（空则 `Microsoft YaHei`），**不内嵌字体**（pptxgenjs 不支持嵌字体）——交给别人的机器需装着该字体；底图不受影响。
  - 用法：`export.mjs <svg>` 默认出 pptx；`make.mjs --export` / `compose.mjs --export` 同样；`--no-pptx` 关掉。`export.mjs` 可选 `--title <标题> --notes <备注> --font-family <名>`；`compose --export` 自动把该图命中的讲稿句写进备注页。
  - 验收：`node test/check-pptx.mjs`（A 对比胶囊+VS / E 折行多行 / J 瀑布含负值+脚注 / O 步骤）；`python-pptx` 也能打开（`Presentation(path)` → 1 页、1 张图、N 个 TEXT_BOX）。
- **PNG / PDF 都由 `.text.svg` 渲染**（所见即所改，三者一致）。
- **自定义字体自动内嵌**：`export.mjs` 读 style（`--style` 可换）→ `fontFaceCss()` 把字体文件 base64 写进打印页 `@font-face`；`make.mjs --export` 同样自动带上。`--no-font` 可关。
- **Chromium 中文路径坑**：本机 Chrome headless 遇到含中文的路径会静默失败（退出码空、无输出）。`exportFiles()` 已处理：一律在 `os.tmpdir()`（ASCII）里写页面与产出，再 `copyFileSync` 回中文目录——不要绕过它直接调 chrome。
- Chrome 定位顺序：`CHROME_PATH` 环境变量 → Chrome/Edge 常见安装路径（Win/mac/Linux）。
- **PDF 文字可搜（P2-4 自动修正）**：Chrome 打印的 PDF 会把部分汉字映射成康熙部首/兼容表意字码位（「金」→ U+2FA6「⾦」、「一」→ U+2F00「⼀」），视觉正常但搜「合作资金」搜不到。`exportFiles()` 出完 PDF 自动调 `fixPdfToUnicodeBuffer()`（`lib/pdf-text.mjs`）：解析 xref → 找到各字体 `/ToUnicode` → inflate → 只对兼容区码位做 NFKC 归一并重组 bfchar → deflate → 重写对象与 xref。**只改字符映射表，不动字形/版面**，单页尺寸与字节流不变；`--no-pdf-fix` 可关。已有 PDF 可单独修：`node scripts/fix-pdf.mjs <file.pdf> [--dry-run]`。限制：只处理经典 xref 表 + 单一 FlateDecode（Chrome 正常输出）；增量更新的 PDF、xref 流会跳过并在 `skipped` 列出。
- 历史 PDF（修复前导出）仍可能含部首码位：重跑一次导出或 `scripts/fix-pdf.mjs` 即可。

### 7. 交付

- **矢量可编辑** → `.text.svg`；**位图** → `.png`；**打印/嵌入** → `.pdf`；**要进 PPT 改字** → `.pptx`（文字原生可改、图形是底图）；**网页预览** → `.html`。
- **口径脚注**已由 `lib/footnote.mjs` 标准后处理自动加（见 §5），导出三格式都会带上，**不要再手写一层**；脚注文字是真 `<text>`，导出层 `foToText` 不会碰它。
- **图标**：已改为**本地内联**（`lib/icons.mjs` 注册进引擎；`lib/icons.json` 含 2522 个 Lucide 图标 + 480 个业务词别名）。DSL 写 `icon 合作资金` / `icon trending-up` / `icon lucide:star`，渲染进 SVG 的 `<symbol>`（`stroke="currentColor"`，跟随条目配色），**不联网**；未收录的词 → 虚线占位图标 + `icon-miss` 校验告警（不静默走远程）。查词：`node scripts/icon.mjs lookup 收益比例`；加别名：改 `lib/icon-aliases.json` → `npm run build-icons`（离线加 `--offline` 只重算别名）。验收：`node test/check-icons.mjs`。
- **字体**：`style.json.fontFamily` 留空 = 内置 Alibaba PuHuiTi（度量已注册，不截断）。换成你文档的字体：
  1. `node scripts/register-font.mjs <字体.ttf|otf|ttc> [--bold <粗体文件>] --write` → 生成 `lib/font-metrics/<名>-400/-700.json` 并写入 `fontFamily / fontFile / fontMetrics`；
  2. 之后 `make.mjs` **自动注册度量**（不需要手动 import），`export.mjs` **自动把字体 base64 内嵌进 `@font-face`** → PNG/PDF 用的一定是文档字体（PDF BaseFont 可验证），不依赖系统是否安装；
  3. `node scripts/register-font.mjs --show` 查当前配置，`--reset` 恢复内置字体。TTC 用 `--ps <PostScript名>` 选字体（如 `--ps MicrosoftYaHei`）；可变字体用 `--wght 400`。
  - 只写 `fontFamily` 不配 `fontMetrics` 会**直接报错**（不再静默截断）。
  - `.text.svg` 里只有 `font-family="你的字体"` 字符串：要改字请装好该字体，或直接用 PNG/PDF。

## 维护

- **重建目录 / 检索页**（升级引擎或改关键词后）：`npm run build-catalog` → 同时刷新 `lib/catalog.json` 与 `out/catalog.html`（2 秒内，不联网）；检查 `families` 计数与 `deprecated` 标记，并跑 `node test/check-catalog.mjs`。**改检索页**：编辑 `lib/catalog-page.mjs` 的 `STRUCTURE_HINTS`（结构中文词，如漏斗/饼图）、`FAMILY_META`（中文名/用途/颜色）、`FAMILY_INTENTS`（意图→家族，**必须与 `lib/select.mjs` 的 `FAMILY_OF_INTENT` 一致**，测试会断言）；改完 `npm run build-catalog && node test/check-catalog.mjs`。页面是纯静态 HTML + 内联 JS，不引外部资源；参考用例取 `test/cases.json` 的 `expect.chosen`，只链接 `out/` 里实际存在的 `case-<id>.html`。
- **进度看 CHECKLIST.md**：已完成 / 待优化 P1–P3 / 明确不做都在那里，做完一项改一项。
- **改脚注**：改 `style.json.footnote`（样式/标签词）或 `lib/footnote.mjs`（折行/画布加高）；改完跑 `npm test` 看 `footnoteLines` 与校验。
- **改规则**：`lib/select.mjs` 的 `VETO`（硬否决）、`PREF_BASE / PREF_VALUE / PREF_INTENT / PREF_SHAPE / PREF_MULTI`（族内与意图优先级）。新否决要有 id + 人话 reason，因为要让用户看到「为什么没选 X」。改完跑 `npm test`：用例期望锁了 Top1，变化会报 `selection-drift`；确认新选型更对就同步更新 `test/cases.json` 的 `expect`（并说明原因）。跑分口径/目标线在 `lib/score.mjs`（`GOLD_TARGETS` / `evaluateRow` / `scoreRows`），改完跑 `node test/check-score.mjs`。
- **黄金评测集跑分 / 扩用例（P3-2）**：在 `test/cases.json` 增删用例必须保持 `expect.family + expect.chosen`（否则该条不计 Top1/Top3 分母并列入 `unlocked`）；`npm test` 自动刷新 `out/score.{json,txt}`；只重算不渲染 `node scripts/score.mjs`，强制重跑 `--run`；检查未命中：`out/score.json` 的 `misses` + `byIntent`。验收 `npm run test:score`。
- **敏感数据（P3-3）**：见「数据安全与脱敏」——对外模板/演示只用脱敏代号+指数；真脚注在本地补；分享 `out/` 前确认不含真值。改脱敏建议只改 SKILL.md 该节，不要往 `lib/` 塞示例真值。
- **否决日志 / 权重复盘（P1-4）**：用户否掉选型 → `node scripts/veto-log.mjs add --case <id> --reason "太长" [--picked <模板>]`；月度 `stats --since 30d` → `apply --since 30d` 生成 `lib/weights.json` → `npm test` 确认不退化（`selection-drift` 按 §2.6 处理）；要回基线 `veto-log.mjs reset`。改原因码/别名 → `lib/veto-log.mjs` 的 `VETO_REASONS`；改阈值/加减分 → `scripts/veto-log.mjs` 的 `params()` 或 `--min/--penalty-per/--max-penalty/--boost-per/--max-boost`；改完跑 `node test/check-veto.mjs`。不要手改 `lib/weights.json`（由日志重算）。
- **改结构**：`lib/compare-cn.mjs` 覆盖了引擎的 `compare-binary-horizontal`（深引 `node_modules/@antv/infographic/esm/designs/structures/registry.js` 的 `registerStructure`，所以 package.json 里 `@antv/infographic` 必须锁精确版本 `0.2.20`，升级引擎前先重看该文件与结构 props）。其他结构不要随手覆盖；要新结构优先提 issue/模板而不是 fork。
- **改配色**：改 `lib/palettes.json`（保留 source 出处）或 `style.json` 的 custom；不要在各处散落色值。改完 `node scripts/build-palettes-page.mjs && node test/check-contrast.mjs`（对比度阈值/脚注灰常量在 `lib/palettes.mjs` 的 `CONTRAST_THRESHOLDS` / `FOOTNOTE_COLORS`，后者与 `footnote.mjs` 的 `FOOTNOTE_DEFAULTS` 同源，测试会校验）。
- **改导出**：`lib/export.mjs`（text.svg/PNG/PDF）、`lib/pptx.mjs`（PPTX 文本解析+文本框几何+底图）；改完跑 `check-export` + `compare_export.py`（5 个用例的像素差与 PDF 文本）与 `node test/check-pptx.mjs`（A/E/J/O 的 OOXML 断言）。PPTX 的 <text> 定位依赖累计 `<g transform>`；引擎若出现新 transform 类型或 `translate(x, NaN)`，`parseTransform` 会告警并忽略（与浏览器渲染一致）。
- **改 PDF 兼容字/文本**：改 `lib/pdf-text.mjs`（`isCompatCodePoint` 范围、`normalizeTargetHex` 归一、`normalizeCmapText` bfchar/bfrange 重写、`fixPdfToUnicodeBuffer` xref/对象重组）；改完跑 `node test/check-pdftext.mjs`（真实导出 A：原始 PDF 检出 2FA6/2F00 → 修复后 0 兼容字、可搜「基础资金/两方案/口径/方案 A/收益比例」、幂等、CLI）。
- **改字体**：换字体走 `scripts/register-font.mjs`（别手改 style.json 的 fontFamily）；改完跑 `node test/check-font.mjs`（会临时注册一种本机字体验证：无告警、PDF 内嵌、未注册报错）。字体度量 JSON 是用户本机生成物，不随 skill 分发（`lib/font-metrics/README.txt`）。
- **改图标**：内置图标由 `npm run build-icons` 从 lucide-static@1.92.0 生成（下载 8MB 到内存、不落 node_modules）；加中文/业务词只改 `lib/icon-aliases.json`，再 `npm run build-icons`（没网用 `--offline` 只重算 aliases，校验每个别名指向的图标存在）；改完跑 `node test/check-icons.mjs`。不要手改 `lib/icons.json`。
- **回归**：`npm test`；报告在 `out/cases.html`，机读结果 `out/cases-result.json`，跑分 `out/score.json` / `out/score.txt`。全量验收 `npm run test:all`（回归 + 图标 + 字体 + 编排 + PPTX + 否决日志 + PDF 兼容字 + 目录检索页 + 对比度 + 布局体检 + 黄金跑分）。
- **改导出后加跑布局体检**：`npm run test:layout`（= `python test/check-layout.py`；阈值 `MIN_EDGE_PT / BODY_RULE_GAP_PT / OVERLAP_MIN_RATIO` 在脚本顶部；判定逻辑改完先跑 `python test/check-layout.py --self-test`）。
- **改编排（多图）**：改 `lib/compose.mjs`（拆句、角色判定、数据集匹配打分、主/辅图选择、`datasetToDsl`、对应表生成）或 `scripts/compose.mjs`（编排页 HTML、CLI、导出）；改完跑 `npm run test:compose`，并 `node scripts/compose.mjs test/brief-example.json --export` 重生成示例产物 `out/compose-promo-review/`（验收样例：5 句讲稿 → 主图 funnel + 辅图 license + 5 行对应表）。
- **单例强制模板**：`node scripts/make.mjs test/cases.json --only A --template <模板ID>`（仍会做校验，能立刻暴露「字段不兼容」）。
