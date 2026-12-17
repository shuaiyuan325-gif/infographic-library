# 信息图库 · 任务清单（活文档）

> 更新：2026-12-17。每完成一项就改状态；验收命令都可在 `infographic-library/` 目录直接跑。
> 状态：`已完成` / `进行中` / `未开始` / `明确不做（边界）`。

## 一、总目标回顾

输入：**数据 + 想说的话（意图/口径）**（+ 可选：用户自己的模板或色值）。
输出：**选了哪种信息图 + 为什么 + 成品（可改的 SVG / PNG / PDF / HTML）+ 口径脚注**。
路径：`意图 → 选模板 → 填 DSL → 配色 → 渲染 → 口径脚注 → 校验 → 导出`。

## 二、已完成（可复跑验证）

| # | 模块 | 状态 | 证据 / 命令 |
|---|---|---|---|
| 1 | 模板目录：276 个模板 / 7 家族 / 结构·字段·是否显示 value 全部自动抽取 | 已完成 | `lib/catalog.json`（`npm run build-catalog` 重建）；7 家族计数：hierarchy 112 / sequence 83 / list 29 / compare 20 / relation 18 / chart 11 / quadrant 3 |
| 2 | 选型层：意图 → 家族 → 硬否决 → 族内优先级打分 → 1 推荐 + 2 备选 + 否决理由 | 已完成 | `lib/select.mjs`；关键否决：`mustShowValue` 必须命中 `supportsValue` 模板（否则数字静默丢）、>7 类禁用饼图、时间点 <4 禁用折线、弃用模板剔除 |
| 3 | 七场景回归（对比 / 转化 / 趋势 / 构成 / 层级 / 关系 / 四象限） | 已完成 | `npm test` → `out/cases.html`、`out/cases-result.json`，7/7 通过 |
| 4 | 配色库 13 套（引擎内置 / 2022–2026 年度色 / 无障碍 / 报告风），逐条带 `source` 出处 | 已完成 | `lib/palettes.json`、`out/palettes.html`（每套含真实样张） |
| 5 | 自定义配色：色值直填 / 从 PPT·DOCX·XLSX·HTML·CSS·SVG 提取 | 已完成 | `scripts/palette.mjs custom / extract`；`out/palette-test` 验证过 |
| 6 | **配色入口（创建时询问）**：三选一（自备模板或色值 / 从库选 / 沿用默认）；也支持当次覆盖不改配置 | 已完成 | `node scripts/palette.mjs ask`；`make.mjs … --palette <id> | --palette-from <文件> | --palette-colors "#aa,#bb"` |
| 7 | 风格注入：`style.json` 唯一来源（paletteMode / paletteId / custom / footnote / fontFamily），渲染只读它 | 已完成 | `lib/palettes.mjs` `resolveStyle()`、`lib/render.mjs` `themeBlock()` |
| 8 | 渲染与 HTML 预览 | 已完成 | `scripts/make.mjs` → `out/case-<id>.svg` + `.html` |
| 9 | 校验层：SVG/viewBox、主数据键、value 能力、期望文字（数字+标签）是否真在图上 | 已完成 | `lib/validate.mjs`；回归里 7/7 校验通过；强制错模板 `--template chart-pie-plain-text` 能报错 |
| 10 | **口径脚注标准后处理**：viewBox 加高 + 分隔线 + 真 `<text>` 自动折行（字段标签不拆、行尾分隔符不留） | 已完成 | `lib/footnote.mjs`、`scripts/footnote.mjs`；`style.json.footnote`；`make.mjs` 自动执行；校验 `ig-footnote` + 脚注文字；7/7 用例全部带脚注 |
| 11 | 导出层：`foreignObject → 真 <text>`（可编辑 SVG）、PNG（2x）、PDF（单页矢量、文字可提取） | 已完成 | `lib/export.mjs`、`scripts/export.mjs`、`make.mjs --export`；`node test/check-export.mjs && python test/compare_export.py out/export` |
| 12 | 导出验收：5 个用例（A/C/E/F/G）像素对比 + PDF 页数/文字/未越界 | 已完成 | `out/export/compare-report.txt`：mean diff 0.96–2.98、单页、脚注文字进 PDF |
| 13 | 文档：SKILL.md（工作流+坑）、references/dsl-syntax.md、本 CHECKLIST | 已完成 | 本目录 |
| 14 | **图标内联（P1-2）**：内置 Lucide 1.92.0 共 2522 图标 + 480 业务词别名，`lib/icons.mjs` 注册本地资源加载器替代远程检索；未收录 → 虚线占位 + `icon-miss` 校验 | 已完成 | `lib/icons.json` 0.95MB、`lib/icon-aliases.json`、`scripts/build-icons.mjs`、`scripts/icon.mjs`；`node test/check-icons.mjs` 全 PASS（断网 0 请求、16 词抽样全中、占位告警）；7 用例图标 0 占位 |
| 15 | **自定义字体度量注册（P1-1）**：`register-font.mjs` 解析 TTF/OTF/WOFF/TTC（含 TTC 选字体、可变字体 `--wght`）→ `lib/font-metrics/*.json` → 写 style.json；渲染前自动注册；导出 PNG/PDF 以 base64 `@font-face` 内嵌该字体；未注册度量直接报错 | 已完成 | `lib/fonts.mjs`、`scripts/register-font.mjs`（`--show/--reset/--write/--style`）、`test/check-font.mjs` 9/9 PASS；实测等线/微软雅黑（TTC）/楷体/Noto VF 均可解析；PDF BaseFont = `DengXian`、`MicrosoftYaHei` 且含 FontFile2 |
| 16 | **回归用例扩到 30 条 / 13 意图（P1-3）**：为 `list / ranking / distribution / steps / process / timeline` 补齐，另加 2 条 conversion/trend/composition、SWOT、6 方关系、3 层层级、风险四象限、逐项增减瀑布；每条带脚注，`expect.family + expect.chosen` 锁定 Top1（漂移报 `selection-drift`） | 已完成 | `test/cases.json`（30 条，A–AD）、`test/run-cases.mjs` 输出意图覆盖；`npm test` 30/30 通过（覆盖：compare3 conversion2 trend2 composition2 hierarchy3 relation3 quadrant2 list3 ranking2 distribution2 steps2 process2 timeline2）；负向测试改 expect 能报漂移 |
| 17 | **选型规则修正（扩用例时暴露）**：意图首选序 `PREF_INTENT`（timeline→sequence-timeline*、steps→sequence-steps*、process→snake/zigzag/steps）、逐项增减→瀑布 `PREF_SHAPE`、多根对照（SWOT）→`compare-swot` `PREF_MULTI`；`PREF_VALUE.list` 只留支持 value 的模板 | 已完成 | `lib/select.mjs`；对应用例 J/K/L/O/P/Q/R/S/T/Z 锁定 Top1 全通过 |
| 18 | **compare-binary-horizontal 结构覆盖**：引擎原版只渲染 children、分隔符硬编码英文 `Pros`/`Cons`、**对比双方名称完全缺失**；`lib/compare-cn.mjs` 重注册同名结构 → 顶部双方名称色块（palette[0]/[1]）+ 中间 `VS` 徽，保留 flipped 镜像与几何；`@antv/infographic` 精确锁 `0.2.20` | 已完成 | `lib/compare-cn.mjs`、`lib/render.mjs` 自动 `installCompareCn()`；用例 A/AA 图上出现「方案 A / 方案 B」+ VS；30/30 回归通过 |
| 19 | **脚注必填提醒（P2-2）**：`footnoteAudit()` 判「有没有脚注 + source/period 是否齐」；`makeCase` 产出 `warnings`（`footnote-gap` 未写 / `footnote-partial` 缺字段）并带 `footnoteAudit`；CLI 告警打 stderr + JSON 字段；`--require-footnote` 把告警升为校验不通过 `footnote-required`；回归报告卡片标黄告警数/内容 | 已完成 | `lib/footnote.mjs` `footnoteAudit/FOOTNOTE_REQUIRED/FOOTNOTE_FIELD_ALIASES`、`scripts/make.mjs`、`test/run-cases.mjs`；负向测试：无脚注 → `footnote-gap`（加 `--require-footnote` → `ok:false` + `footnote-required`）、仅 source → `footnote-partial`（missing `period`）、source+period/文本/中文键 → `okForDelivery:true`；30 条回归全带脚注 0 告警 |
| 20 | **多图编排 / 提炼层（P2-1）**：`brief`（一段汇报稿 + 多数据集）→ 拆句、抽 claim / evidence / caveat → 按关键词/标题/标签/数值匹配数据集 → 判 1 图或 1 主 + N 辅（权重排序，超 `maxCharts` 进 `dropped` 并告警 `charts-capped`）→ 数据集自动转 DSL（`series/compare/list/sequence/tree/relation` 或直接给 `dsl`）、自动填 intent/shape/expectText → 逐图 `makeCase` → 写 `index.html` 编排页 + `correspondence.md` 讲稿—图元素对应表 + `plan.json`；caveat 命中数据集时自动并入该图脚注 `note` | 已完成 | `lib/compose.mjs`、`scripts/compose.mjs`、`test/brief-example.json`、`test/check-compose.mjs`、`npm run compose`；`npm run test:compose` 全 PASS；示例 `node scripts/compose.mjs test/brief-example.json --export` → `out/compose-promo-review/`：5 句 / 174 字符汇报稿 → 2 图（主图 `funnel`→`sequence-stairs-front-compact-card`，辅图 `license`→`compare-binary-horizontal-badge-card-arrow`）+ 5 行对应表 + PNG/PDF；单图、超 `maxCharts`、原始 DSL、缺脚注/必填均验证 |
| 21 | **导出补 PPTX（P2-3）**：混合方案——文字（`.text.svg` 真 `<text>`）→ **PowerPoint 原生文本框**（累计 `<g transform>` 定位；字号/颜色/粗体/字距/对齐/`dominant-baseline=central` 垂直居中；`<tspan>` 多行放同一框）；图形/图标/色块/脚注分隔线 → 去 `<text>` 后 Chrome 3x 底图铺满。一页=一图、页面按图宽高比；备注页可写讲稿 | 已完成 | `lib/pptx.mjs`（`exportPptx/collectSvgTexts/layoutTextBoxes/parseTransform`）、`scripts/export.mjs`（默认出 .pptx，`--no-pptx`/`--title`/`--notes`/`--font-family`）、`scripts/make.mjs` / `scripts/compose.mjs`（`--export` 自动带、编排写讲稿进备注、页内 PPTX 链接）、`test/check-pptx.mjs` **78/78 PASS**（A 胶囊+VS、E 折行、J 瀑布+脚注、O 步骤：解压 OOXML 校验 1 页/`txBox=1` 数=文字数/`<a:t>` 无丢字/底图像素/`sldSz`/备注/无 NaN）；`python-pptx` 可打开（1 页、1 图、N 个 TEXT_BOX）；`pptxgenjs@4.0.1` |
| 22 | **校验补 `svg-nan`（P2-3 连带发现）**：`chart-column-simple` 传 `"38%"` 字符串 → 引擎算出 `y="NaN"`，柱子和标签在浏览器里静默丢失/堆到左上角；原来校验只查文字存在（foreignObject 里文字还在）所以漏过。新增 `svg-nan` 硬报错；用例 L 改为数值 `38/31/14/10/7`（单位写 desc） | 已完成 | `lib/validate.mjs`（`svg-nan`）、`test/cases.json` 用例 L；`test/check-pptx.mjs` 含 `svg-nan` 负向断言；30/30 回归无 NaN；用例 L PNG 目检柱形+读数正常 |
| 23 | **否决日志 & 权重迭代闭环（P1-4）**：`logs/veto-log.jsonl` 记用户否掉的选型（`{ts,case,intent,family,chosen,reason,reasonLabel,reasonRaw,note,picked,user}`，中文原话归一成 `too-long / too-flashy / too-plain / not-like-original / too-complex / too-empty / wrong-structure`，未知按原话保留）；`summarizeVetoes()` 按原因/意图/模板/改选统计并给建议；`applyWeights()` 由日志聚合写 `lib/weights.json`（同模板被否 ≥2 → 扣分 (n−min+1)×10 上限 40；改选 ≥2 → 加分 n×8 上限 24；`--since 30d` 窗口，幂等，`--dry-run`）；`selectTemplate` 打分叠加权重（`why` 写「否决日志扣分/加分」），不改 `VETO/PREF_*`；`makeCase` 的 `selection-drift` 会列出权重并提示 `reset` | 已完成 | `lib/veto-log.mjs`、`lib/weights.json`（空）、`scripts/veto-log.mjs`（add/list/stats/suggest/apply/reset/reasons）、`test/check-veto.mjs` **56/56 PASS**（原因归一 / 跨 15 天日志窗口 / 坏行容忍 / apply 幂等+dry-run / 权重把 case A 的 Top1 由 arrow 翻成 vs 并触发 `selection-drift` / reset 后 30 条选型回到基线 / CLI 全链路）；真实日志从首次 `add` 起累积（目录自动创建） |
| 24 | **PDF 汉字 ToUnicode 兼容字修正（P2-4）**：Chrome 打印 PDF 时把「金/一/口/比/至/首/入/大/生」等映射成康熙部首（U+2FA6/U+2F00…），视觉正常但搜「基础资金」搜不到。`lib/pdf-text.mjs` 解析经典 xref → 各字体 `/ToUnicode` 流 inflate → 只对兼容区（U+2E80–2FDF / F900–FAFF / 2F800–2FA1F）做逐字符 NFKC 归一 → 重组 bfchar（>100 条拆块；简单 bfrange 展开；数组型保留）→ deflate → 重写对象与 xref；只改字符映射表、不动字形/版面。`exportFiles()` 默认自动修，`--no-pdf-fix` 关；`scripts/fix-pdf.mjs` 可单独修已有 PDF | 已完成 | `lib/pdf-text.mjs`、`scripts/fix-pdf.mjs`、`lib/export.mjs`、`scripts/export.mjs`、`scripts/make.mjs`/`compose.mjs` 带出 `pdfTextFix`；`test/check-pdftext.mjs` **47/47 PASS**（真实 case-A：原始 PDF 检出 7 字体/6 目标如 2FA6、pdfplumber 搜不到「基础资金」；修复后 0 兼容字符、可搜「基础资金/两方案/口径/方案 A/收益比例/渠道独占」、单页尺寸不变、字符数一致、幂等；`--no-pdf-fix` 与 `fix-pdf.mjs` CLI 均验；坏 PDF/空 buffer 不崩） |
| 25 | **模板目录检索页（P2-5）**：`lib/catalog-page.mjs` 纯函数生成 `out/catalog.html`（静态表 + 内联 JS，无外部依赖）；`npm run build-catalog` 同时刷新 `catalog.json` 与检索页。7 张家族卡筛选、搜索框（中文词/ID/结构/数据键/组件，多词空格 AND，大小写不敏感）、仅支持数值 / 隐藏已弃用（默认）/ 方向 lr·tb 过滤、计数、`/` 聚焦 `Esc` 清空、URL 参数分享（`?q=漏斗&family=sequence&val=1`）；每行标结构/数据键/条目组件/方向/数值/中文关键词 chips/参考用例（`test/cases.json` 的 `expect.chosen` → `out/case-<id>.html`）；`STRUCTURE_HINTS` 32 条中文结构词（漏斗/饼图/时间线/四象限/VS…）；`FAMILY_INTENTS` 与 `select.FAMILY_OF_INTENT` 由测试锁一致 | 已完成 | `lib/catalog-page.mjs`、`scripts/build-catalog.mjs`（build 即出页）、`test/check-catalog.mjs` **55/55 PASS**（中文关键词与映射一致 / `filterCatalog` 家族·AND·数值·方向·大小写 / 276 行静态表·7 卡·转义 / 脚本语法 / 产物同步）；Chrome headless `--dump-dom` 实测：首屏 `273 / 276`（隐藏 3 弃用）、`?q=漏斗` → 1 条、`?family=list&val=1` → 11 条、`?family=quadrant` → 0 条 + 引导文案；截图目检正常 |

| 26 | **对比度校验（P2-6）**：`lib/palettes.mjs` 新增 `relativeLuminance() / contrast(hex1,hex2) / isDarkBg() / footnoteColorFor() / contrastAudit() / auditPalette()`；阈值 `CONTRAST_THRESHOLDS = {primary:4.5, footnote:3, graphic:3}`（主色/正文 vs 底 ≥ 4.5、脚注灰 vs 底 ≥ 3 为硬指标；数据色 < 3 仅告警）。深底自动用 `#C3CAD2` 算脚注（`FOOTNOTE_COLORS` 与 `footnote.mjs` 的 `FOOTNOTE_DEFAULTS` 同源）；13 套逐套读数：**12/13 达标**，`antv` 主色 `#1783FF` 白底 3.67:1 判不达标（`palettes.json` note 已注明），边界套 ibm 4.51 / tableau10 4.55 通过，全部脚注 ≥ 3.99；`makeCase` 渲染前出 `contrast-low` 告警（不拦渲染，JSON `palette.contrast`）；CLI `palette.mjs list` 主色后括号标读数、不达标 `!`，`show` 带 `_contrast`，`use/custom/extract --write` 打印读数与提示；`build-palettes-page.mjs` 每卡加「主色/底色 · 脚注/底色 · 数据色最低」三项读数、色块 chip 标对比度数值、不达标卡片标红（`cflag bad` + 红边）、数据色偏浅标黄、页头 `12 / 13` 与「只看不达标」筛选 | 已完成 | `lib/palettes.mjs`、`lib/footnote.mjs`、`scripts/palette.mjs`、`scripts/build-palettes-page.mjs`、`scripts/make.mjs`、`out/palettes.html`（Chrome headless 截图目检 antv 卡片标红）；`test/check-contrast.mjs` **38/38 PASS**（WCAG 黑白 21:1 / 对称 / 3 位 hex / 非法色值报错 / 边界 #767676 4.54 过、#777777 4.48 不过 / 13 套读数 / antv 标红 / 深底脚注反色 / 浅色自定义出 `contrast-low` / `palettes.html` 产物同步 / CLI 读数），并纳入 `npm run test:all` |

| 27 | **文字溢出 / 遮挡体检（P2-7）**：`test/check-layout.py` 用 pdfplumber 取 PDF 文字层每个 word 的 bbox（页面 = viewBox × 0.75pt），单独判定：超出页面 `text-overflow`、距页边 < 6pt `edge-margin`、正文底边贴/越分隔线 `body-crosses-divider`、脚注缺行 `footnote-missing` / 多字 `footnote-zone` / 压线 `footnote-above-rule` / 过低 `footnote-low`、两文字框相交（>1pt 且 ≥12% 面积）`text-overlap`、页面比例≠viewBox `page-aspect`、文字层空 `no-text`。核心 `evaluate()` 纯函数 + `--self-test` 12 项合成用例；脚注行比对做 NFKC + 连字符族归一（PDF 把 `–` 映射成 `‒`）。默认验收：自动导出 7 个用例（A/C/E/F/G/J/O）PDF 到 `out/layout-check/`（缺/过期才导，`--refresh` 强制），再以 `case-A.text.svg` 标题替换成超长文本（viewBox 不变）构造负向 `case-OVERFLOW`；`--audit <目录> --svg-dir <目录>` 可体检任意已有 PDF；写 `out/layout-check/report.txt` 并支持 `--json` | 已完成 | `test/check-layout.py`（12/12 自检 + **7/7 用例通过**：边距最小 L15 / T16.1 / R18.11 / B11.81pt，脚注行 1–6/1–6 全齐，正文→分隔线间隙 32.3–70.8pt，重叠 0；负向标题 bbox(-15.3, 16.1, 398.5, 34.1) vs 页宽 395.0pt → 左越界 15.3 / 右越界 3.5 报 `text-overflow`；`--audit out/export` 5/5 通过）；`package.json` `test:layout` 并纳入 `test:all`。局限：只看 PDF 文字层，图形/图标与文字遮挡仍需 PNG 目检 / PPTX OOXML |

| 28 | **黄金评测集自动跑分（P3-2）**：`lib/score.mjs` 纯函数 `toResultRow() / evaluateRow() / scoreRows() / formatScore()`：以 `test/cases.json` 30 条（均锁 `expect.family + expect.chosen`）为黄金集，四项指标——**Top1 命中率**（chosen === 黄金模板）、**Top3 召回**（黄金模板在 chosen + 2 备选内）、**渲染成功率**（有选中模板且无非选型类 issue；`selection-drift/expect-family` 不算渲染失败）、**脚注完整率**（脚注 ≥1 行且 `footnoteAudit.okForDelivery`）；默认目标线 `GOLD_TARGETS` 四项 1.0，任一未达标退出码 1；输出 `misses` 未命中清单 + `byIntent` + `records` + `unlocked`。`test/run-cases.mjs` 自动写 `out/score.json` / `out/score.txt` 并在 `out/cases.html` 顶栏显示四项；`scripts/score.mjs` 独立 CLI（读 cases-result / `--run` 重跑 / `--from` / `--json` / `--out`）；`test/check-score.mjs` 验收 | 已完成 | `lib/score.mjs`、`scripts/score.mjs`、`test/run-cases.mjs`、`test/check-score.mjs` **52/52 PASS**（单条判定：Top1/Top3 漂移/选型 issue 不算渲染失败/脚注缺字段/0 行/异常行/家族漂移；混合 4 条 → 1/4、3/4、3/4、3/4 与未命中清单；自定义目标线；空集；未锁黄金；摘要文本；黄金集完整性 30 条/13 意图/模板存在/家族一致；真实结果四项 30/30 + `out/score.json`/`score.txt` 同步；CLI 正向 status 0、改漂移一条 → status 1 仅 top1 未达标；`--run` 重算 status 0）| 2026-12-17 |
| 29 | **敏感数据脱敏提示（P3-3）**：`SKILL.md` 新增「数据安全与脱敏」章节：工具链全程本地（图标内联、字体本地、静态 HTML、本机 Chrome 导出），但对话经过模型——未公开报价/预算/收益比例/合同条款/个人信息/客户名单不要原文进对话；四类脱敏做法（绝对金额→区间或指数、主体名称→代号、具体条款→只留比较维度与档位、时间/来源→可留区间或「内部评审版」）；真脚注本地补（`case.footnote` / `scripts/footnote.mjs --source --period`）不必贴对话；`out/` 分享前确认不含真值；`logs/veto-log.jsonl` 只写模板 id 与原因 | 已完成 | `SKILL.md`「数据安全与脱敏（P3-3）」+ 维护条目；渲染/导出本地性依据：`lib/icons.mjs`（本地 Lucide，0 网络）、`lib/fonts.mjs`（本地字体文件）、`lib/export.mjs`（本机 Chrome）、`lib/catalog-page.mjs`（纯静态页） | 2026-12-17 |

## 三、未完成 / 待优化（按优先级）

### P1 · 直接影响「像不像我的文档 / 能不能稳定交付」

| # | 事项 | 为什么现在不够 | 建议做法 | 验收 |
|---|---|---|---|---|
| ~~P1-1~~ | ~~自定义字体度量注册~~ | ✅ 已完成（2026-12-17） | 见上表 #15 | — | — |
| ~~P1-2~~ | ~~图标改内联 SVG~~ | ✅ 已完成（2026-12-17） | 见上表 #14 | — | — |
| ~~P1-3~~ | ~~回归用例从 7 条扩到 25–40 条~~ | ✅ 已完成（2026-12-17，30 条 / 13 意图） | 见上表 #16–#18 | — | — |
| ~~P1-4~~ | ~~否决日志 & 权重迭代闭环~~ | ✅ 已完成（2026-12-17） | 见上表 #23（日志 + 窗口统计 + 权重 + 回归锁定） | — | — |

### P2 · 提升完整度与专业度

| # | 事项 | 为什么现在不够 | 建议做法 | 验收 |
|---|---|---|---|---|
| ~~P2-1~~ | ~~多图编排 / 提炼层~~ | ✅ 已完成（2026-12-17） | 见上表 #20 | — |
| ~~P2-2~~ | ~~脚注「必填提醒」~~ | ✅ 已完成（2026-12-17） | 见上表 #19 | — |
| ~~P2-3~~ | ~~导出补 PPTX~~ | ✅ 已完成（2026-12-17） | 见上表 #21（文字原生可改、图形底图；`python-pptx`/OOXML 验收通过） | — |
| ~~P2-4~~ | ~~PDF 汉字 ToUnicode 兼容字~~ | ✅ 已完成（2026-12-17） | 见上表 #24（自动修 CMap + 可搜「基础资金」；`--no-pdf-fix` 可关） | — |
| ~~P2-5~~ | ~~模板目录检索页迁进 skill~~ | ✅ 已完成（2026-12-17） | 见上表 #25（`npm run build-catalog` 同时产出 `out/catalog.html`：家族卡 / 中文词搜索 / 过滤 / 参考用例 / 分享链接；`check-catalog` 55 项通过） | — |
| ~~P2-6~~ | ~~对比度与深底校验~~ | ✅ 已完成（2026-12-17） | 见上表 #26（`contrastAudit()` + 13 套读数 + `palettes.html` 标红 + `contrast-low` 告警；`check-contrast` 38 项通过） | — |
| ~~P2-7~~ | ~~文字溢出 / 遮挡体检~~ | ✅ 已完成（2026-12-17） | 见上表 #27（`test/check-layout.py`：7 用例全过 + 长标题负向报 `text-overflow` + 12 项判定自检；`npm run test:layout`） | — |

### P3 · 体系化 / 可选

| # | 事项 | 说明 |
|---|---|---|
| P3-1 | 自建版式 / 模板（中文分隔符「优势—短板」等） | **可选 / 不建议现在投入**：`registerDivider/registerTemplate` 未从包根导出，只能深路径；原型在 `poc-antv/prototype-cn.mjs`。长期用要锁版本或 fork |
| ~~P3-2~~ | ~~黄金评测集 + 自动跑分~~ | ✅ 已完成（2026-12-17）：见上表 #28（30 条黄金集四项指标 30/30；`npm test` 自动出 `out/score.json` / `score.txt`；`scripts/score.mjs` CLI；`check-score` 52 项通过） |
| ~~P3-3~~ | ~~敏感数据提示~~ | ✅ 已完成（2026-12-17）：见上表 #29（`SKILL.md`「数据安全与脱敏」：工具链本地 + 脱敏四法 + 真脚注本地补 + 分享前检查） |
| P3-4 | 固定 16:9 画布容器 | **可选**：引擎按内容自适应（传 width/height 不锁画布）；做汇报页时由外层 HTML 容器约束比例；`lib/render.mjs` 的 `toHtml` 已提供预览容器 |

## 四、明确不做（边界，写进 SKILL.md）

- **精确统计图**：散点、箱线、误差条、双轴、对数轴、甘特——本库 `chart-*` 只有 11 个基础模板；这类需求明确告诉用户另接 ECharts / Plotly，或只做示意版式。
- **自由插画 / 海报 / 照片级设计稿**：本库是结构化信息图，不做自由绘制。
- **交互式数据看板 / 动态数据应用**：不在本 skill 范围（走网页应用路径）。
- **从书里扫描截图入库**：只用类型名 + 场景句 + 自绘示意，不存原书图片（版权）。

## 五、下一步建议顺序

1. ~~**P1-2 图标内联**~~ ✅ 2026-12-17
2. ~~**P1-1 字体度量注册**~~ ✅ 2026-12-17
3. ~~**P1-3 扩回归用例**~~ ✅ 2026-12-17（连带修了选型偏好与 compare 结构）
4. ~~**P2-2 脚注必填提醒**~~ ✅ 2026-12-17
5. ~~**P2-1 多图编排 / 提炼层**~~ ✅ 2026-12-17（示例：5 句汇报稿 → 2 图 + 对应表）
6. ~~**P2-3 导出补 PPTX**~~ ✅ 2026-12-17（原生文本框 + 3x 底图，一页一图；连带补 `svg-nan` 校验）
7. ~~**P1-4 否决日志 & 权重迭代闭环**~~ ✅ 2026-12-17（日志 + 月度聚合权重 + 回归锁定；真实日志从首次 `add` 起累积）
8. ~~**P2-4 PDF 汉字 ToUnicode 兼容字**~~ ✅ 2026-12-17（自动修 CMap，搜「合作资金」通过）
9. ~~**P2-5 模板目录检索页**~~ ✅ 2026-12-17（`out/catalog.html`：276 模板 / 中文词搜索 / 过滤 / 参考用例；`check-catalog` 55 项通过）
10. ~~**P2-6 对比度校验**~~ ✅ 2026-12-17（`contrastAudit()`：主色/底 ≥ 4.5、脚注/底 ≥ 3；12/13 达标，antv 3.67 标红；`check-contrast` 38 项通过）
11. ~~**P2-7 文字溢出 / 遮挡体检**~~ ✅ 2026-12-17（`test/check-layout.py`：7 用例 7/7 + 长标题负向报 `text-overflow` + 12 项自检；`npm run test:layout`）
12. ~~**P3-2 黄金评测集自动跑分**~~ ✅ 2026-12-17（`lib/score.mjs` + `scripts/score.mjs`：30 条 / 13 意图，Top1 30/30、Top3 30/30、渲染 30/30、脚注 30/30；`out/score.json` + `score.txt`；`check-score` 52 项通过）
13. ~~**P3-3 敏感数据脱敏提示**~~ ✅ 2026-12-17（`SKILL.md`「数据安全与脱敏」：工具链本地 / 脱敏四法 / 真脚注本地补 / 分享前检查）

> P1–P3 的必做项至此全部完成；剩余仅 P3-1（自建版式）、P3-4（固定 16:9 容器）为可选/不建议，见上表。
