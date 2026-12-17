// 图标层验收：
//  1) 断网（fetch 直接抛错）渲染用例 A 仍成功，图标全部本地命中，0 次网络请求
//  2) 10+ 业务词抽样：中文/业务同义词/直连 Lucide 名都解析到语义正确的图标
//  3) 未收录关键词 → 占位图标 + 校验报 icon-miss（不静默联网）
// 用法：node test/check-icons.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resolveIcon, installIconLoader, PLACEHOLDER_ICON } from '../lib/icons.mjs';
import { makeCase } from '../scripts/make.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(join(root, 'lib/catalog.json'), 'utf8'));
const cases = JSON.parse(readFileSync(join(root, 'test/cases.json'), 'utf8'));
const caseA = cases.find((c) => c.id === 'A');

let fails = 0;
const ok = (cond, label, extra = '') => {
  if (!cond) fails++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`);
};

// 断网桩：任何 fetch 都算失败并计数
let fetchCalls = 0;
globalThis.fetch = async (url) => { fetchCalls++; throw new Error(`offline stub blocked fetch: ${url}`); };

const rA = await makeCase(caseA, { style: { colorPrimary: '#1F3A5F', colorBg: '#FFFFFF', palette: ['#1F3A5F', '#C8553D'], name: 'test' }, catalog });
ok(rA.validation.ok, '断网渲染用例 A 校验通过', rA.validation.issues.map((i) => i.msg).join('; '));
ok(fetchCalls === 0, '断网渲染 0 次网络请求', `fetchCalls=${fetchCalls}`);
ok((rA.icons?.misses || []).length === 0, '用例 A 图标 0 占位', JSON.stringify(rA.icons?.used?.map((x) => `${x.keyword}→${x.name}`)));
ok((rA.svg.match(/<symbol /g) || []).length >= 4, 'SVG 内含本地图标 symbol', `symbols=${(rA.svg.match(/<symbol /g) || []).length}`);
ok(!/weavefox|www\.weavefox/.test(rA.svg), 'SVG 不含远程图标地址');

// 10+ 业务词抽样（关键词 → 期望 Lucide 名 → 语义）
const samples = [
  ['合作资金', 'coins'],
  ['收入', 'banknote'],
  ['收益比例', 'percent'],
  ['独占', 'lock'],
  ['合作期', 'calendar'],
  ['增长', 'trending-up'],
  ['下滑', 'trending-down'],
  ['客户', 'users'],
  ['风险', 'triangle-alert'],
  ['工厂', 'factory'],
  ['项目', 'briefcase'],
  ['四象限', 'grid-2x2'],
  ['合同', 'file-text'],
  ['时间线', 'timeline'],
  ['growth', 'trending-up'],
  ['lucide:rocket', 'rocket'],
];
let sampleOk = 0;
for (const [kw, want] of samples) {
  const hit = resolveIcon(kw);
  const pass = !!hit && hit.name === want && /^<svg [^>]*viewBox="0 0 24 24"/.test(hit.svg) && hit.svg.includes('currentColor');
  if (pass) sampleOk++;
  if (!pass) console.log(`      ✗ ${kw} → ${hit ? hit.name : 'MISS'}（期望 ${want}）`);
}
ok(sampleOk === samples.length, `业务词抽样 ${sampleOk}/${samples.length} 命中正确图标`, samples.map(([k, v]) => `${k}→${v}`).join(' '));

// 占位符与告警：未收录关键词
installIconLoader();
const badCase = {
  id: 'X',
  name: '占位测试',
  intent: 'list',
  shape: { n: 2 },
  data: 'data\n  title 图标占位测试\n  desc 含未收录关键词\n  lists\n    - label 要点一\n      desc 用已知中文别名\n      icon 合作资金\n    - label 要点二\n      desc 用未收录词\n      icon 完全不存在的词',
};
const rX = await makeCase(badCase, { style: { colorPrimary: '#1F3A5F', colorBg: '#FFFFFF', palette: ['#1F3A5F', '#C8553D'], name: 'test' }, catalog, templateOverride: 'list-row-horizontal-icon-arrow' });
const miss = rX.validation.issues.find((i) => i.code === 'icon-miss');
ok(!!miss && /完全不存在的词/.test(miss.msg), '未收录关键词触发 icon-miss 校验', miss?.msg || '(无)');
ok(rX.icons.used.some((u) => u.keyword === '合作资金' && u.name === 'coins'), 'DSL 里中文别名 合作资金→coins 生效');
ok(rX.svg.includes('stroke-dasharray="4 4"'), '未收录关键词渲染为虚线占位图标');
ok(fetchCalls === 0, '未收录关键词也没有触发远程检索', `fetchCalls=${fetchCalls}`);
ok(!!PLACEHOLDER_ICON, '占位图标常量存在');

console.log(fails ? `\n${fails} 项未通过` : '\n图标层验收全部通过');
if (fails) process.exitCode = 1;
