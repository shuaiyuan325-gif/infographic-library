字体度量文件目录（由 scripts/register-font.mjs 生成，按字体分文件，例如 <postscript名>-400.json / -700.json）。

- 这些文件是「你的字体」的度量数据（字形宽度/上下伸部），只为本机生成，不要提交/分发字体度量或字体文件（尤其微软雅黑、等线等商业字体）。
- 目录留空时：style.json.fontFamily 为空 → 用引擎内置 Alibaba PuHuiTi（度量已注册）；
- 要换字体：node scripts/register-font.mjs <字体文件.ttf|otf|ttc> [--bold <粗体>] --write
- 查看/还原：node scripts/register-font.mjs --show | --reset
