// ============================================================
// bundle.js —— 单文件打包工具（保留使用）
// ------------------------------------------------------------
// 作用：把模块化的项目合并成一个可双击打开的网页
// 用法：node bundle.js   →  生成 NovelFlow-单机版.html
//
// 什么时候要重新打包？
//   只要你改了 js/ 里的任何文件或 style.css，就重新跑一次，
//   否则单机版还是旧内容。
//
// 原理：只做「内联」（把 CSS 和 8 个模块塞进 HTML），
//       并去掉 import / export —— 业务逻辑一行都不改。
// ============================================================
const fs = require('fs');
const cp = require('child_process');
const R = __dirname + '/';

let html = fs.readFileSync(R + 'index.html', 'utf8');

/* ---------- 1. CSS 内联 ---------- */
const css = fs.readFileSync(R + 'style.css', 'utf8');
html = html.replace(/<link rel="stylesheet" href="style\.css">/, '<style>\n' + css + '\n</style>');

/* ---------- 2. JS 模块内联（按依赖顺序） ---------- */
const files = ['lexicon.js', 'rules.js', 'ruleEngine.js', 'prompts.js', 'templates.js', 'llm.js', 'engine.js', 'ui.js', 'history.js', 'main.js'];
const parts = [];

for (const f of files) {
  const src = fs.readFileSync(R + 'js/' + f, 'utf8').replace(/\r\n/g, '\n');
  const out = [];
  let inImport = false;

  for (const line of src.split('\n')) {
    if (/^\s*import\b/.test(line)) {                       // 跳过 import（可能多行）
      inImport = !/from\s+['"][^'"]+['"]\s*;/.test(line);
      continue;
    }
    if (inImport) {
      if (/from\s+['"][^'"]+['"]/.test(line)) inImport = false;
      continue;
    }
    out.push(line.replace(/^(\s*)export\s+/, '$1'));       // 去掉 export，保留缩进
  }
  parts.push(`/* ══════════ ${f} ══════════ */\n` + out.join('\n'));
}

html = html.replace(/<script type="module" src="js\/main\.js"><\/script>/,
  '<script>\n' + parts.join('\n\n') + '\n</script>');

fs.writeFileSync(R + 'NovelFlow-单机版.html', html, 'utf8');

/* ---------- 3. 自检 ---------- */
const body = html.match(/<script>([\s\S]*)<\/script>/)[1];
fs.writeFileSync(R + '_bcheck.js', body, 'utf8');
let ok = true;
try {
  cp.execSync('node --check _bcheck.js', { stdio: 'pipe' });
} catch (e) {
  ok = false;
  console.log('❌ JS 语法错误:\n' + e.stderr.toString().slice(0, 600));
}
fs.unlinkSync(R + '_bcheck.js');

const extJs = /<script[^>]+src=/.test(html);
const extCss = /<link[^>]+stylesheet/.test(html);

console.log('──────── 打包结果 ────────');
console.log('JS 语法       :', ok ? '通过' : '失败');
console.log('外部 js 引用  :', extJs ? '有（异常）' : '无');
console.log('外部 css 引用 :', extCss ? '有（异常）' : '无');
console.log('文件大小      :', (fs.statSync(R + 'NovelFlow-单机版.html').size / 1024).toFixed(1), 'KB');
console.log('──────────────────────────');
console.log(ok && !extJs && !extCss ? '✅ 生成成功：NovelFlow-单机版.html（可双击打开）' : '❌ 存在问题，请检查');
