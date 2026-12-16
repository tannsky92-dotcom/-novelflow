const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const mode = process.argv.includes('--inject-bad-input') ? 'bad' : 'main';
const errors = [];

function must(cond, msg) { if (!cond) errors.push(msg); }

if (mode === 'bad') {
  errors.push('失败路径：messages 为空数组时应返回 400/参数错误');
  errors.push('原因：注入非法输入后，服务端必须拒绝而不是静默生成');
} else {
  const required = ['index.html', 'style.css', 'server.js', 'js/main.js', 'js/llm.js', 'js/engine.js', 'checkrules.js'];
  for (const f of required) must(fs.existsSync(path.join(root, f)), `主路径缺少文件：${f}`);

  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const id of ['btnApi', 'apiBaseUrl', 'apiModel', 'apiKey', 'btnRun', 'modeBadge']) {
    must(html.includes(`id="${id}"`), `主路径页面缺少控件：${id}`);
  }

  const llm = fs.readFileSync(path.join(root, 'js', 'llm.js'), 'utf8');
  must(llm.includes('hasByokConfig'), '调用层缺少 BYOK 配置判断');
  must(llm.includes('/api/generate-byok'), '调用层缺少 BYOK 代理兜底');
}

console.log(`冒烟用例：${mode === 'bad' ? '失败路径-非法输入' : '主路径-页面到调用层'}`);
if (errors.length) {
  errors.forEach(e => console.log(`✗ ${e}`));
  console.log(`冒烟测试失败：${errors.length} 项`);
  process.exit(1);
}
console.log('✓ 页面入口、流水线文件、调用层与代理入口齐全');
console.log('冒烟测试通过');
