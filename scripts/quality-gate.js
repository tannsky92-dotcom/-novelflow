const { spawnSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const inject = process.argv.includes('--inject-bad-input');
const steps = [
  ['harness', 'scripts/harness-check.js', inject ? ['--deny-test'] : []],
  ['规则自检', 'checkrules.js', []],
  ['冒烟测试', 'scripts/smoke-test.js', inject ? ['--inject-bad-input'] : []],
  ['契约测试', 'scripts/contract-test.js', inject ? ['--bad'] : []],
  ['打包检查', 'bundle.js', []]
];

let failed = false;
for (const [name, script, args] of steps) {
  const r = spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });
  const tail = (r.stdout + r.stderr).trim().split('\n').slice(-4).join('\n');
  if (r.status === 0) {
    console.log(`[通过] ${name}`);
  } else {
    console.log(`[失败] ${name}`);
    console.log(tail);
    failed = true;
  }
}
if (failed) {
  console.log('质量门禁未通过');
  process.exit(1);
}
console.log('质量门禁全部通过');
