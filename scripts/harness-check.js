const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const mode = process.argv.includes('--deny-test') ? 'deny' : 'normal';
const errors = [];

const required = ['AGENTS.md', 'CONTEXT.md', 'TOOLS.md', 'README.md', 'server.js', 'js/llm.js', 'scripts/quality-gate.js'];
for (const f of required) if (!fs.existsSync(path.join(root, f))) errors.push(`缺少必需文件：${f}`);

if (mode === 'deny') {
  errors.push('钩子拦截：注入越权改动 scripts/../.env（测试用，未真实读取密钥）');
}

const scanFiles = ['js/llm.js', 'js/main.js', 'server.js', 'index.html', 'README.md', 'AGENTS.md', 'CONTEXT.md', 'TOOLS.md'];
const secretPattern = /(sk-[A-Za-z0-9]{16,}|[A-Za-z0-9_-]{32,}\.[A-Za-z0-9_-]{16,})/;
for (const f of scanFiles) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  if (secretPattern.test(text)) errors.push(`疑似密钥样式字符串：${f}`);
}

const gitignore = fs.existsSync(path.join(root, '.gitignore')) ? fs.readFileSync(path.join(root, '.gitignore'), 'utf8') : '';
if (!gitignore.includes('.env')) errors.push('.gitignore 未包含 .env');

console.log(`harness 检查：${mode === 'deny' ? '注入越权样例' : '正常扫描'}`);
if (errors.length) {
  errors.forEach(e => console.log(`✗ ${e}`));
  console.log(`harness 未通过：${errors.length} 项`);
  process.exit(1);
}
console.log('✓ 必需文件齐全，未发现疑似密钥样式字符串，.gitignore 含 .env');
console.log('harness 通过');
