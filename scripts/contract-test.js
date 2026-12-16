const fs = require('fs');
const path = require('path');

const fixtureName = process.argv.includes('--bad') ? 'bad' : 'ok';
const contract = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'contracts', 'tool-contract.json'), 'utf8'));
const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'contracts', 'fixtures.json'), 'utf8'));

const errors = [];
function check(obj, spec, label) {
  for (const f of spec.required) {
    if (!(f in obj)) errors.push(`${label}: 缺少字段 ${f}`);
  }
  for (const [f, t] of Object.entries(spec.types)) {
    if (f in obj && typeof obj[f] !== t) errors.push(`${label}: 字段 ${f} 类型应为 ${t}，实际 ${typeof obj[f]}`);
  }
}

check(fixtures[fixtureName].success, contract.success, 'success');
check(fixtures[fixtureName].denied, contract.denied, 'denied');
if (!contract.success.allowedResults.includes(fixtures[fixtureName].success.result)) errors.push('success: result 不在约定枚举内');
if (!contract.denied.allowedResults.includes(fixtures[fixtureName].denied.result)) errors.push('denied: result 不在约定枚举内');
if (!contract.denied.allowedReasonKeywords.some(k => String(fixtures[fixtureName].denied.message).includes(k))) {
  errors.push('denied: 拒绝原因未命中约定关键词');
}

console.log(`契约版本：${contract.version}`);
console.log(`夹具：${fixtureName}`);
if (errors.length) {
  errors.forEach(e => console.log(`✗ ${e}`));
  console.log(`契约测试失败：${errors.length} 项`);
  process.exit(1);
}
console.log('✓ 字段齐全、类型正确、失败种类在约定内');
console.log('契约测试通过');
