# DSL 速查（infographic 语法）

首行 `infographic <模板ID>`，然后可选 `theme` 块 + 必选 `data` 块。缩进统一 **2 空格**；键值用 `键 空格 值`；数组条目用 `- ` 开头并换行。

> 完整原文（生成自 @antv/infographic 官方 skill）：`infographic-syntax-creator/references/prompt.md`。这里只留会用到的部分和踩过的坑。

## 结构骨架

```
infographic compare-binary-horizontal-badge-card-arrow
theme
  colorPrimary #1F3A5F
  colorBg #FFFFFF
  palette #1F3A5F #C8553D #E8B84B #7A8A99
data
  title 主标题（放结论）
  desc 副标题（放口径 / 单位 / 时间）
  compares
    - label 方案 A
      icon briefcase
      children
        - label 基础资金
          value 1200万
          icon coins
```

`theme` 不要混进 `data`；`data` 里**只能有一个主数据字段**（`values` / `lists` / `sequences` / `compares` / `root` / `nodes` 六选一，见下）。

## 各家族的主数据字段

| 家族（模板前缀） | 字段 | 条目写法 |
|---|---|---|
| `chart-*` | `values` | `- label Q1` / `value 320` |
| `list-*` | `lists` | `- label 要点` / `desc 说明` / `value 12` / `icon xxx` |
| `sequence-*` | `sequences`（可加 `order asc\|desc`） | `- label 阶段` / `value 120` / `icon xxx` / `desc ...` |
| `sequence-interaction-*` | `sequences` + `relations` | 泳道 `- label 角色` + `children`（节点含 `id`/`step`）；关系 `A - 动作 -> B` |
| `compare-binary-*` | `compares` | **恰好 2 个根节点**，每个都带 `children`，对比项写在各自 `children` 下 |
| `compare-swot` | `compares` | 多个根节点（Strengths / Weaknesses / …），可带 `children` |
| `compare-quadrant-*` / `quadrant-*` | `compares` | **恰好 4 个根节点** |
| `compare-hierarchy-left-right-*` | `compares` | 两侧层级，每侧 `children` 嵌套 |
| `hierarchy-tree-*` / `hierarchy-mindmap-*` | `root` | `root` 下 `children` 递归嵌套，每项 `label`，可带 `value`/`desc`/`icon` |
| `hierarchy-structure` | `items` | 分层：每层 `- label 层名` + `children` 分组 `- label 组名` + `children` 胶囊 `- label 胶囊` |
| `relation-*` | `nodes` + `relations` | 节点 `- id plan` `label 方案方`；关系 `plan - 合作 -> brand` |

条目可用字段：`label`（必填）、`value`（数值/字符串）、`desc`、`icon`、`id`、`step`、`children`。

## 易错点（实测踩过）

1. **`icon` 必须换行缩进写**：
   - 对：`- label 基础资金\n  value 1200万\n  icon coins`
   - 错：`- label 基础资金 value 1200万 icon coins`（整行被并进 label）
2. **`icon` 是本地关键词**：中文业务词/同义词（`合作资金`→coins、`独占`→lock、`收益比例`→percent）或 Lucide 名（`star`、`trending-up`、`gamepad-2`，可加 `lucide:` 前缀强制定直连）。共 2522 个图标 + 480 个别名，离线可用；查词 `node scripts/icon.mjs lookup <词>` / `search <词>`。未收录的词会渲染成虚线占位并报 `icon-miss`（不会联网检索）；要新增别名改 `lib/icon-aliases.json` 后 `npm run build-icons`。需要精确自定义图形时 `icon` 仍可传内联 SVG 对象。
3. **`value` 不是每个模板都渲染**：条目组件只有 `badge-card` / `compact-card` / `circular-progress` / `icon-badge` / `progress-card` 会显示 value；`simple`、`plain-text`、`pill-badge`、`underline-text` 等不认 value（数字静默丢失）。选型器用 `supportsValue` 硬否决挡这个。
4. **模板 ID 与结构类型是两回事**：四象限的结构类型是 `quadrant`（不是 `compare-quadrant`）；`quadrant-*` 三个模板已弃用，用 `compare-quadrant-*`。
5. **`palette` 裸色值**：`palette #1F3A5F #C8553D #E8B84B #7A8A99`（无引号、无逗号）。
6. **`width/height` 不锁画布**：SSR 出图按内容自适应，固定 16:9 用外层容器缩。
7. **`desc` 在部分模板里不显示**（如 sequence 步骤卡）；关键口径别只写在 `desc`，要在标题/标签里也体现，或走脚注。
8. **自定义字体要带度量**：不注册度量就直接写 `font-family Microsoft YaHei` → 标题截断、副标题重叠。正确做法：`node scripts/register-font.mjs <字体.ttf|otf|ttc> [--bold <粗体>] --write`（写 style.json 的 fontFamily/fontFile/fontMetrics），`make.mjs` 渲染前自动注册；只配 fontFamily 没度量会直接报错。
9. **宁可少一个图标，别用错的**：图标语义跑偏比没图标更伤；`icon` 可省略（除非模板名含 `icon`）。拿不准先 `node scripts/icon.mjs lookup <词>`，未收录就换词，不要硬写。

## 主题块（theme）

```
theme
  colorPrimary #1F3A5F
  colorBg #FFFFFF
  palette #1F3A5F #C8553D #E8B84B #7A8A99
```

- `colorPrimary`：主色（标题、强调）。
- `colorBg`：背景。
- `palette`：分类色（按顺序取），4 个够用；超过 4 类会循环复用 → 类别 > 4 时考虑合并「其他」。
- 进阶：`base.text.font-family`、`stylize`（`rough` 手绘 / `pattern` 图案 / 渐变）、`item.*` 细调（少用，易和模板默认打架）。

## 容器尺寸建议

- 报告/网页页：宽度 1200–1400，高度让内容自适应；`max-height` 控在视口 ~85%。
- 打印/幻灯片：外框 1280×720 或 960×540，SVG `width:100%;height:auto` 居中。
