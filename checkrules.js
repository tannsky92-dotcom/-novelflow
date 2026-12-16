// ============================================================
// checkrules.js —— 规则数据自检（用法：node checkrules.js）
// ------------------------------------------------------------
// 按优化方案第六节：改完规则跑一遍，查——
//   重复 id / 权重越界 / 空 patterns / 非法 pos / 空 out /
//   同维度重复 pattern（会导致分数重复累加）/ 排除词与命中词矛盾
// 全部通过退出码 0，有问题退出码 1（方便脚本化）
// ============================================================
const fs = require('fs');
const path = require('path');

// 从 rules.js 提取 BASE_RULES（去掉 export 后用 Function 求值）
const raw = fs.readFileSync(path.join(__dirname, 'js/rules.js'), 'utf8');
const src = raw
  .replace(/^export\s+/gm, '')
  .replace(/^const TAUGHT_KEY.*$/m, "const TAUGHT_KEY='';")
  .replace(/^function getTaught[\s\S]*?^\}/m, 'function getTaught(){return[]}')
  .replace(/^function saveTaught[\s\S]*?^\}/m, 'function saveTaught(){}')
  .replace(/^function withTaught[\s\S]*?^\}/m, 'function withTaught(){return[]}')
  .replace(/^function taughtStyleHits[\s\S]*?^\}/m, 'function taughtStyleHits(){return[]}')
  .replace(/^function rulesForDim[\s\S]*?^\}/m, 'function rulesForDim(){return[]}');
const loaded = new Function(src + '; return { BASE_RULES: BASE_RULES, RULES_VERSION: RULES_VERSION };')();

const BASE_RULES = loaded.BASE_RULES;
const RULES_VERSION = loaded.RULES_VERSION;
const DIMS = ['scene', 'emotion', 'action', 'genre', 'character', 'plot', 'narration', 'dialogue'];
const errors = [], warns = [];
const seenId = new Set(), seenPattern = new Map();

console.log('规则版本: ' + RULES_VERSION + '　条目数: ' + BASE_RULES.length);

for (const r of BASE_RULES) {
  const tag = '[' + r.id + ']';
  if (!r.id) errors.push(tag + ' 缺少 id');
  if (seenId.has(r.id)) errors.push(tag + ' id 重复');
  seenId.add(r.id);
  if (!DIMS.includes(r.dim)) errors.push(tag + ' 维度非法: ' + r.dim);
  if (!Array.isArray(r.patterns) || !r.patterns.length) { errors.push(tag + ' patterns 为空'); continue; }
  if (r.patterns.some(p => !p || typeof p !== 'string')) errors.push(tag + ' patterns 含空词');
  if (!Number.isInteger(r.weight) || r.weight < 1 || r.weight > 3) errors.push(tag + ' 权重越界: ' + r.weight);
  if (!['any', 'head', 'tail'].includes(r.pos || 'any')) errors.push(tag + ' pos 非法: ' + r.pos);
  if (!r.out || !r.out.trim()) errors.push(tag + ' out 为空');
  for (const p of r.patterns) {
    const key = r.dim + ':' + p;
    if (seenPattern.has(key)) warns.push(tag + ' 词「' + p + '」与 [' + seenPattern.get(key) + '] 重复（同维度会重复计分）');
    else seenPattern.set(key, r.id);
  }
  for (const ex of r.exclude || []) {
    for (const p of r.patterns || []) {
      if (ex === p) errors.push(tag + ' 排除词「' + ex + '」等于命中词「' + p + '」，这条规则永远不命中');
    }
  }
}

console.log('—— 结果 ——');
warns.forEach(w => console.log('⚠ 警告: ' + w));
errors.forEach(e => console.log('✗ 错误: ' + e));
if (!errors.length && !warns.length) console.log('✓ 全部通过');
console.log(errors.length ? '共 ' + errors.length + ' 个错误' : '自检完成');
process.exit(errors.length ? 1 : 0);
