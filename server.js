// ============================================================
// server.js —— 本地服务器 + AI 代理（第 5 课升级版）
// ------------------------------------------------------------
// 它现在有两个职责：
//   1. 静态服务：把 index.html / style.css / js/*.js 发给浏览器
//   2. AI 代理  ：替前端去调用大模型，API Key 只存在于这台服务器上
//
// 为什么要这样？因为前端代码是"公开"的（F12 全看得见），
// Key 一旦写进 JS 就等于公之于众。让服务器拿着 Key 去跑，
// 前端永远碰不到它 —— 这是所有 AI 应用的标配架构。
//
// 用法：node server.js   →  http://localhost:8000
// ============================================================
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 8000;

/* ---------- 0. 读取 .env 配置（手写 10 行，不用装第三方库） ---------- */
function loadEnv() {
  const p = path.join(ROOT, '.env');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    // 已存在的系统环境变量优先，不覆盖
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
    }
  }
}
loadEnv();

const API_KEY  = (process.env.LLM_API_KEY || '').trim();
const BASE_URL = (process.env.LLM_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
const MODEL    = (process.env.LLM_MODEL || 'deepseek-chat').trim();

// —— 托管部署配置（本机自用可以全部留空）——
// ACCESS_CODE：访问码。为空=任何人可用（仅限本机）；托管时必须设置，是所有使用者共享的通行码
// ALLOWED_ORIGIN：允许跨域的来源。空=只同源；填 * = 允许双击的单机版 file:// 页面调用
// RATE_LIMIT_PER_MIN：每个 IP 每分钟最多几次 AI 调用（防刷额度）
const ACCESS_CODE    = (process.env.ACCESS_CODE || '').trim();
const ALLOWED_ORIGIN = (process.env.ALLOWED_ORIGIN || '').trim();
const RATE_LIMIT     = Math.max(1, Number(process.env.RATE_LIMIT_PER_MIN) || 12);
const RATE_WINDOW    = 60 * 1000;
const crypto = require('crypto');
const hitLog = new Map();   // IP → 最近请求时间戳

/* ---------- 1. 工具 ---------- */
function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hitLog.get(ip) || []).filter(t => now - t < RATE_WINDOW);
  if (arr.length >= RATE_LIMIT) { hitLog.set(ip, arr); return true; }
  arr.push(now);
  hitLog.set(ip, arr);
  // 偶尔清一次过期 IP，避免长期运行内存缓慢增长
  if (hitLog.size > 5000) {
    for (const [k, v] of hitLog) if (!v.length || now - v[v.length - 1] > RATE_WINDOW) hitLog.delete(k);
  }
  return false;
}
function codeOk(req) {
  if (!ACCESS_CODE) return true;
  const a = Buffer.from(String(req.headers['x-access-code'] || ''));
  const b = Buffer.from(ACCESS_CODE);
  return a.length === b.length && crypto.timingSafeEqual(a, b);   // 防时序侧信道
}
function json(res, code, obj) {
  const s = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(s);
}
function byokEndpoint(baseUrl) {
  const b = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(b)) return null;
  try { new URL(b); } catch { return null; }
  return /\/chat\/completions$/i.test(b) ? b : `${b}/chat/completions`;
}
function readBody(req, onEnd) {
  let body = '';
  req.on('data', c => {
    body += c;
    if (body.length > 1e6) req.destroy();
  });
  req.on('end', () => onEnd(body));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  // 注意：绝不给 .env 配 MIME —— 它含 API Key，只能待在服务器磁盘上
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml'
};

/* ---------- 2. 服务器 ---------- */
http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);

  // 跨域：默认只允许同源；显式配了 ALLOWED_ORIGIN 才放开（单机版 file:// 需要填 *）
  // ★ 托管时千万别留 * + 空访问码，那等于把密钥额度公开
  if (ALLOWED_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN === '*' ? '*' : ALLOWED_ORIGIN);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Access-Code, X-LLM-API-Key, X-LLM-Base-URL, X-LLM-Model');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  /* --- 接口 A：告诉前端"AI 是否可用" --- */
  if (urlPath === '/api/status' && req.method === 'GET') {
    // 访问码也参与状态判定：输错时徽章就如实显示本地模式，不要等生成时才报错
    if (ACCESS_CODE && !codeOk(req)) {
      return json(res, 200, {
        available: false,
        needsCode: true,
        model: '',
        baseUrl: BASE_URL,
        reason: req.headers['x-access-code']
          ? '访问码不正确，请检查后重新保存'
          : '本服务需要访问码，请在「使用说明」里填写'
      });
    }
    return json(res, 200, {
      available: !!API_KEY,
      needsCode: !!ACCESS_CODE,     // 前端据此提示用户输入访问码（不回传访问码本身）
      model: MODEL,
      baseUrl: BASE_URL,
      reason: API_KEY ? '' : '未配置 LLM_API_KEY（当前使用本地规则引擎）'
    });
  }

  /* --- 接口 B：AI 代理（前端唯一能碰的 AI 入口） --- */
  if (urlPath === '/api/generate' && req.method === 'POST') {
    // ① 访问码校验（ OPTIONS 预检不带自定义头，已在上面放行 ）
    if (!codeOk(req)) {
      return json(res, 401, { ok: false, error: ACCESS_CODE ? 'ACCESS_CODE_INVALID' : 'NEED_ACCESS_CODE' });
    }
    // ② IP 限流：先于上游调用，防止有人刷爆模型额度
    if (rateLimited(clientIp(req))) {
      res.setHeader('Retry-After', '60');
      return json(res, 429, { ok: false, error: 'RATE_LIMITED' });
    }
    let body = '';
    // 简单的体积限制，防止被人拿去灌爆（1MB）
    req.on('data', c => {
      body += c;
      if (body.length > 1e6) { req.destroy(); }
    });
    req.on('end', async () => {
      try {
        if (!API_KEY) {
          return json(res, 200, { ok: false, error: 'NOT_CONFIGURED' });
        }
        const { messages, temperature } = JSON.parse(body || '{}');
        if (!Array.isArray(messages) || !messages.length) {
          return json(res, 400, { ok: false, error: 'messages 必须是非空数组' });
        }

        const upstream = await fetch(`${BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${API_KEY}`   // ★ Key 只出现在这里，永远不下发到浏览器
          },
          body: JSON.stringify({
            model: MODEL,
            messages,
            temperature: temperature ?? 0.7,
            stream: false
          })
        });

        const data = await upstream.json();
        if (!upstream.ok) {
          return json(res, 200, { ok: false, error: data?.error?.message || `上游返回 ${upstream.status}` });
        }
        const content = data?.choices?.[0]?.message?.content || '';
        return json(res, 200, { ok: true, content, usage: data?.usage || null });
      } catch (e) {
        return json(res, 200, { ok: false, error: String(e?.message || e) });
      }
    });
    return;
  }

  /* --- 接口 C：BYOK 代理（用户自带 Key，按请求临时使用，不落盘） --- */
  if (urlPath === '/api/generate-byok' && req.method === 'POST') {
    // 如果部署方设置了共享访问码，自带 API 模式也要先过访问码这道门
    if (!codeOk(req)) {
      return json(res, 401, { ok: false, error: ACCESS_CODE ? 'ACCESS_CODE_INVALID' : 'NEED_ACCESS_CODE' });
    }
    if (rateLimited(clientIp(req))) {
      res.setHeader('Retry-After', '60');
      return json(res, 429, { ok: false, error: 'RATE_LIMITED' });
    }

    return readBody(req, async body => {
      try {
        const { messages, temperature } = JSON.parse(body || '{}');
        if (!Array.isArray(messages) || !messages.length) {
          return json(res, 400, { ok: false, error: 'messages 必须是非空数组' });
        }

        const apiKey  = String(req.headers['x-llm-api-key'] || '').trim().replace(/^Bearer\s+/i, '');
        const baseUrl = String(req.headers['x-llm-base-url'] || '').trim();
        const model   = String(req.headers['x-llm-model'] || '').trim();
        if (!apiKey || !model || !byokEndpoint(baseUrl)) {
          return json(res, 400, { ok: false, error: 'BYOK_CONFIG_INVALID' });
        }

        // ★ Key 只在这一次请求内存里出现：不写文件、不进日志、不回传浏览器
        const upstream = await fetch(byokEndpoint(baseUrl), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: temperature ?? 0.7,
            stream: false
          })
        });

        let data = null;
        try { data = await upstream.json(); } catch {}
        if (!upstream.ok) {
          return json(res, 200, {
            ok: false,
            error: data?.error?.message || data?.message || `上游返回 ${upstream.status}`
          });
        }
        const content = data?.choices?.[0]?.message?.content || '';
        return json(res, 200, { ok: true, content, usage: data?.usage || null });
      } catch (e) {
        return json(res, 200, { ok: false, error: String(e?.message || e) });
      }
    });
  }

  /* --- 静态文件 --- */
  const rel = urlPath === '/' ? '/index.html' : urlPath;
  // ★ 托管必防：.env / .git / .codebuddy 等点文件、_ 开头的开发临时文件一律不给下载
  //   （原版把 .env 配进了 MIME，任何人 GET /.env 就能拿到 API Key —— 托管前必须堵死）
  const denied = rel.split('/').some(s => s.startsWith('.')) || /(^|\/)_/.test(rel);
  if (denied) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404 找不到文件');
  }
  let file = path.join(ROOT, rel);
  // 防目录穿越：不允许读 ROOT 之外的文件
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return json(res, 403, { ok: false, error: 'forbidden' });

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 找不到文件');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'text/plain; charset=utf-8' });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log('─'.repeat(52));
  console.log(`✅ NovelFlow 已启动： http://localhost:${PORT}`);
  console.log(`   AI 模式：${API_KEY ? '🟢 已启用（' + MODEL + ' @ ' + BASE_URL + '）' : '⚪ 未配置 → 自动使用本地规则引擎'}`);
  console.log(`   访问码：${ACCESS_CODE ? '🔒 已启用（使用者需在网页「使用说明」里填写）' : '🔓 未设置（仅限本机自用；托管前必须设置 ACCESS_CODE）'}`);
  console.log(`   限流  ：每 IP ${RATE_LIMIT} 次/分钟　跨域：${ALLOWED_ORIGIN || '仅同源'}`);
  console.log('   自带 API：/api/generate-byok 已启用（用户 Key 按请求临时使用，不落盘）');
  if (!API_KEY) console.log('   想启用共享模式：把 .env 里的 LLM_API_KEY 填上，然后重启本服务');
  console.log('─'.repeat(52));
});
