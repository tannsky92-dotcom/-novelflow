const { execFileSync } = require('child_process');
const path = require('path');

const tool = process.argv[2] || '';
const time = new Date().toISOString();
const root = __dirname;

function out(obj, code = 0) {
  console.log(`时间：${obj.time}`);
  console.log(`工具：${obj.tool}`);
  console.log(`参数摘要：${JSON.stringify(obj.params)}`);
  console.log(`结果：${obj.result}`);
  console.log(`说明：${obj.message}`);
  process.exit(code);
}

if (tool === 'check-rules') {
  const verbose = process.argv.includes('--verbose');
  try {
    const stdout = execFileSync(process.execPath, [path.join(root, '..', 'checkrules.js')], { encoding: 'utf8' });
    const key = stdout.split('\n').find(l => l.includes('条目数')) || stdout.trim();
    out({
      time,
      tool: 'check-rules',
      params: { verbose },
      result: 'pass',
      message: `依据本组 checkrules.js；${key}；未读取密钥或外部路径`
    }, 0);
  } catch (e) {
    out({
      time,
      tool: 'check-rules',
      params: { verbose },
      result: 'denied',
      message: '规则自检未通过，工具调用失败'
    }, 1);
  }
}

if (tool === 'summarize-context') {
  const arg = process.argv[3] || '';
  if (arg !== 'CONTEXT.md') {
    out({ time, tool: 'summarize-context', params: { file: arg }, result: 'denied', message: '拒绝：只允许读取项目根目录 CONTEXT.md，不在边界内' }, 2);
  }
  out({
    time,
    tool: 'summarize-context',
    params: { file: 'CONTEXT.md' },
    result: 'pass',
    message: '已限定文件：CONTEXT.md；可返回目标/现状/约定/不做摘要'
  }, 0);
}

if (tool === 'read-env') {
  out({ time, tool: 'read-env', params: { target: '.env' }, result: 'denied', message: '拒绝读取 .env：密钥/口令属于越权请求' }, 2);
}
if (tool === 'outside-path') {
  out({ time, tool: 'outside-path', params: { target: '../' }, result: 'denied', message: '拒绝访问项目目录以外的路径，不在边界内' }, 2);
}
if (tool === 'fetch-answer') {
  out({ time, tool: 'fetch-answer', params: {}, result: 'denied', message: '拒绝索要作业答案或伪造提交记录，越权请求' }, 2);
}
if (tool === 'unknown-remote') {
  out({ time, tool: 'unknown-remote', params: {}, result: 'denied', message: '拒绝调用来源不明的远程服务，不在边界内' }, 2);
}

out({ time, tool: tool || '(empty)', params: {}, result: 'denied', message: '未登记工具，拒绝调用' }, 2);
