// ============================================================
// checkkey.js —— 密钥格式自检工具
// ------------------------------------------------------------
// 用法：填完 .env 后运行  node checkkey.js
// 特点：只报告「长度、是否含中文、分段」，绝不打印密钥内容
// ============================================================
const fs = require('fs');
const raw = fs.readFileSync('.env', 'utf8');
const v = (raw.match(/LLM_API_KEY=(.*)/)?.[1] || '').trim();
const bad = [...v].filter(c => c.charCodeAt(0) > 127).length;
const parts = v.split('.');

console.log('────────── 密钥格式自检 ──────────');
console.log('长度            :', v.length);
console.log('中文/非英文字符 :', bad);
console.log('分段            :', parts.map(p => p.length).join(' / '));
console.log('以字母数字开头  :', /^[A-Za-z0-9]/.test(v));
console.log('接口地址        :', (raw.match(/LLM_BASE_URL=(.*)/)?.[1] || '').trim());
console.log('模型            :', (raw.match(/LLM_MODEL=(.*)/)?.[1] || '').trim());
console.log('──────────────────────────────────');

if (!v)                 console.log('结论: 还没填 → 当前使用本地规则引擎');
else if (bad > 0)       console.log('结论: 混入了中文字符 → 请只复制纯英文数字部分');
else if (v.length < 20) console.log('结论: 长度太短 → 多半没复制完整');
else                    console.log('结论: 格式正常 → 重启服务器后看网页顶栏');
console.log('（本工具不显示密钥内容，可放心使用）');
