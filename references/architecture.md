# 信息图库 · 架构与维护参考

> 本文件存放目录结构、各模块职责、内部实现与维护命令；日常出图请先看精简版 `SKILL.md`。

## 目录结构

```text
infographic-library/
├── SKILL.md                 Agent 日常操作手册（精简版）
├── CHECKLIST.md             已完成项、待优化与边界清单
├── style.json               全局默认风格入口（配色 / 脚注 / 字体）
├── profiles/                命名场景配置（corp-report / external-pitch / social-card）
├── lib/
│   ├── catalog.json         276 条模板目录（npm run build-catalog 生成，勿手改）
│   ├── catalog-page.mjs     目录检索页生成（out/catalog.html）
│   ├── palettes.json        13 套配色库（逐条带 source 出处）
│   ├── palettes.mjs         配色解析 + WCAG 对比度校验（主色/脚注 ≥ 4.5:1，数据色 ≥ 3:1）
│   ├── profiles.mjs         场景配置加载与合并（--profile）
│   ├── extract-palette.mjs  从 PPTX/DOCX/XLSX/HTML/CSS/SVG 提取配色
│   ├── icons.json           2522 个本地 Lucide 图标 + 480 个中文别名
│   ├── icon-aliases.json    中文业务词 → Lucide 映射表（改完跑 npm run build-icons）
│   ├── icons.mjs            本地图标加载器（注册进引擎，零网络请求）
│   ├── fonts.mjs            自定义字体度量注册 + @font-face 内嵌
│   ├── input.mjs            统一输入解析（原始 DSL / 结构化 JSON / CSV / Markdown 表格）
│   ├── density.mjs          信息密度前置检查（按家族检查项数、单条字数与总字数）
│   ├── preview.mjs          Top1 + 2 备选并排预览页（preview-<id>.html）
│   ├── select.mjs           意图→家族→硬否决→打分（叠加按意图隔离的否决权重）
│   ├── veto-log.mjs         否决日志（logs/veto-log.jsonl）与权重聚合（lib/weights.json）
│   ├── compose.mjs          多图编排规划（拆句/抽结论·证据·口径/对应表）
│   ├── render.mjs           DSL 拼装 + @antv/infographic/ssr 渲染 + HTML 预览
│   ├── compare-cn.mjs       覆盖 compare-binary-horizontal（双方名称色块 + VS 圆徽）
│   ├── validate.mjs         渲染后校验（svg-nan / 数据键 / 正文与脚注正交文本校验 / 图标）
│   ├── footnote.mjs         口径脚注后处理（加高画布 + 分隔线 + 真 <text> + 重复保护）
│   ├── export.mjs           foreignObject→<text> + 本机 Chrome headless 导出 PNG/PDF
│   ├── pdf-text.mjs         PDF ToUnicode 兼容字修正（康熙部首/兼容表意字 → 标准汉字）
│   ├── pptx.mjs             SVG→PPTX（原生文本框 + 3x 底图；支持 auto 与 16:9 安全版心）
│   └── score.mjs            黄金评测集跑分（Top1 / Top3 / 渲染 / 脚注）
├── scripts/
│   ├── ig.mjs               统一 CLI 入口（make / preview / export / compose / palette / profile ...）
│   └── ...                  各子命令脚本
├── references/
│   ├── dsl-syntax.md        DSL 语法速查
│   └── architecture.md      本文件
└── test/                    30 条黄金用例（cases.json）+ 全链路验收脚本
```

## 关键实现约定

1. **锁版本依赖**：`@antv/infographic@0.2.20` 精确锁版本（`lib/compare-cn.mjs` 深路径导入 `structures/registry.js` 覆盖双侧对比结构）。
2. **Chromium 中文路径兼容**：`lib/export.mjs` 统一在 ASCII `os.tmpdir()` 中调用本机 Chrome headless，再复制回中文目录。
3. **PDF 文字可搜**：`lib/pdf-text.mjs` 自动修正 Chrome 打印 PDF 的 ToUnicode 兼容字（支持 `bfchar` 与多行 `bfrange`），只改 CMap 不动字形。
4. **PPTX 版心模式**：`--slide-layout auto`（按图宽高比自适应）或 `--slide-layout 16:9`（锁定 `13.333 × 7.5 in`，默认安全边距 `top=1.1, right=0.6, bottom=0.4, left=0.6 in`）。
5. **否决日志权重**：按 `intent::templateId` 隔离存储（兼容旧版纯 `templateId` 键），避免跨意图污染。

## 维护命令

```bash
npm run build-catalog      # 重建 lib/catalog.json + out/catalog.html
npm run palettes-page      # 重建 out/palettes.html
npm run build-icons        # 从 lucide-static 重建图标库（--offline 只重算别名）
npm test                   # 30 条黄金用例回归 + out/cases.html + out/score.json/txt
npm run test:all           # 全部 12 项验收脚本（含布局体检、PPTX OOXML、PDF 兼容字等）
```
