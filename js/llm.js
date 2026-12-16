// ============================================================
// llm.js —— 与真实大模型通信的唯一出口
// ------------------------------------------------------------
// ★ 安全铁律：这个文件里绝对不能出现 API Key。
//   前端代码是公开的（F12 全看得见），Key 写在这里 = 送给所有人。
//
// ★ 第 8 课修订：把"声称的容错"变成"真实的容错"
//   1. 真超时：用 AbortController 硬性掐断，不再无限等待
//   2. 说人话：把上游错误码翻译成中文原因（余额不足 / 密钥无效 / 限流 / 超时）
//   3. 不当成功：任何失败都带回明确原因，由界面显示出来
// ============================================================

let available = null;   // null = 还没探测过；true / false = 已确认
let modelName = '';
let accessCode = '';    // 服务器共享模式：服务提供方给你的访问码

/* ---------- BYOK：用户自带 API（长期方案，优先于共享访问码） ----------
 * Key 只放在当前标签页的 sessionStorage：
 *   - 不写进网页代码
 *   - 不发给我们的服务器
 *   - 关闭标签页后自动消失
 * 前提：用户填写的接口是 OpenAI 兼容格式，且服务商允许浏览器跨域调用。
 */
const BYOK_STORE = 'nf_byok_v1';
let byok = loadByok();

function loadByok() {
  try {
    if (typeof sessionStorage === 'undefined') return {};
    const raw = sessionStorage.getItem(BYOK_STORE);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}
function persistByok() {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (hasByokConfig()) sessionStorage.setItem(BYOK_STORE, JSON.stringify(byok));
    else sessionStorage.removeItem(BYOK_STORE);
  } catch { /* 隐私模式下不可写：本次会话内仍可用 */ }
}
export function hasByokConfig() {
  return Boolean(byok && byok.apiKey && byok.baseUrl && byok.model);
}
export function getByokConfig() {
  return {
    apiKey: byok.apiKey || '',
    baseUrl: byok.baseUrl || '',
    model: byok.model || '',
    configured: hasByokConfig()
  };
}
export function setByokConfig({ apiKey, baseUrl, model }) {
  byok = {
    apiKey: String(apiKey || '').trim(),
    baseUrl: String(baseUrl || '').trim().replace(/\/+$/, ''),
    model: String(model || '').trim()
  };
  persistByok();
  available = null;
  modelName = '';
  return hasByokConfig();
}
export function clearByokConfig() {
  byok = {};
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(BYOK_STORE); } catch {}
  available = null;
  modelName = '';
}

// 由页面入口调用：设置访问码（改了要重新 checkAI 才能刷新徽章）
export function setAccessCode(code) { accessCode = String(code || '').trim(); }
export function getAccessCode() { return accessCode; }
// 所有请求都带上访问码；本机自用没设码时不带，行为与以前完全一致
function headersWithCode(extra) {
  return Object.assign({}, extra || {}, accessCode ? { 'X-Access-Code': accessCode } : {});
}

function chatEndpoint(baseUrl) {
  const b = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!b) return '';
  return /\/chat\/completions$/i.test(b) ? b : `${b}/chat/completions`;
}

// 用户自带 API：优先浏览器直连 OpenAPI 兼容接口，不经我们的服务器
async function askByokDirect(messages, temperature, timeoutMs) {
  if (!hasByokConfig()) return { ok: false, reason: 'BYOK_NOT_CONFIGURED' };
  const endpoint = chatEndpoint(byok.baseUrl);
  if (!endpoint) return { ok: false, reason: '请填写正确的接口地址 Base URL' };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const key = byok.apiKey.replace(/^Bearer\s+/i, '');
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`
      },
      body: JSON.stringify({
        model: byok.model,
        messages,
        temperature: temperature ?? 0.7,
        stream: false
      }),
      signal: ctrl.signal
    });

    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const msg = data?.error?.message || data?.message || `上游返回 ${res.status}`;
      return { ok: false, reason: mapError(msg) };
    }
    const content = String(data?.choices?.[0]?.message?.content || '').trim();
    if (!content) return { ok: false, reason: 'AI 返回内容为空' };
    return { ok: true, content };
  } catch (e) {
    if (e && e.name === 'AbortError') {
      return { ok: false, reason: `AI 响应超时（超过 ${timeoutMs / 1000} 秒）` };
    }
    return { ok: false, reason: mapError(e?.message || e) };
  } finally {
    clearTimeout(timer);
  }
}

// CORS 兜底：直连失败时，通过当前网站的 /api/generate-byok 临时转发
// 服务器只在本次请求内存中使用用户 Key，不保存、不打印、不回传
async function askByokProxy(messages, temperature, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await tryFetch('/api/generate-byok', {
      method: 'POST',
      headers: headersWithCode({
        'Content-Type': 'application/json',
        'X-LLM-API-Key': byok.apiKey.replace(/^Bearer\s+/i, ''),
        'X-LLM-Base-URL': byok.baseUrl,
        'X-LLM-Model': byok.model
      }),
      body: JSON.stringify({ messages, temperature }),
      signal: ctrl.signal
    });
    if (!res) return { ok: false, reason: '未连接到本地服务器' };
    if (res.status === 404) return { ok: false, reason: 'NO_BYOK_PROXY' };

    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok || !data?.ok) return { ok: false, reason: mapError(data?.error) };
    const content = String(data.content || '').trim();
    if (!content) return { ok: false, reason: 'AI 返回内容为空' };
    return { ok: true, content };
  } catch (e) {
    if (e && e.name === 'AbortError') {
      return { ok: false, reason: `AI 响应超时（超过 ${timeoutMs / 1000} 秒）` };
    }
    return { ok: false, reason: mapError(e?.message || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function askByok(messages, temperature, timeoutMs) {
  if (!hasByokConfig()) return { ok: false, reason: 'BYOK_NOT_CONFIGURED' };

  const direct = await askByokDirect(messages, temperature, timeoutMs);
  if (direct.ok) return direct;

  // 只有 CORS / 网络类错误才走代理；密钥、余额、模型名等错误直接返回，避免重复扣费/混淆原因
  if (/浏览器无法直连|CORS|NetworkError|Failed to fetch|fetch failed/i.test(direct.reason)) {
    const proxied = await askByokProxy(messages, temperature, timeoutMs);
    if (proxied.ok) return proxied;
    if (!/NO_BYOK_PROXY|404|找不到文件|NOT_CONFIGURED/i.test(proxied.reason)) return proxied;
  }
  return direct;
}

// 给设置面板用：发一条极短消息验证 Key / Base URL / Model / CORS 是否打通
export async function testByokConnection(timeoutMs = 12000) {
  if (!hasByokConfig()) return { ok: false, reason: '请先填写 API Key、Base URL 和模型名' };
  return askByok([{ role: 'user', content: '请只回复 OK。' }], 0, timeoutMs);
}

// 单机版（直接双击打开的 file:// 页面）没有同源服务器，
// 所以依次尝试：① 当前站点（正常服务器模式）② 本机 8000 端口（服务器在后台跑着）
// 两个都连不上就走本地规则引擎 —— 功能一个不少，只是不调用大模型
const API_BASES = ['', 'http://localhost:8000'];

async function tryFetch(path, options) {
  let lastBad = null;   // 服务器有响应但状态不对（如 500）：带回给调用方看具体错误
  for (const base of API_BASES) {
    try {
      const r = await fetch(base + path, options);
      if (r.ok) return r;
      lastBad = r;
    } catch (e) {
      // ★ 超时（AbortController 掐断）必须如实上抛，让调用方报「响应超时」；
      //   不能混进「连不上服务器」里（实测抓到的误报 bug：长提示词生成超 20 秒时，
      //   曾被错报成「未连接到本地服务器」，误导排错方向）
      if (e && e.name === 'AbortError') throw e;
      /* 其他网络错误：换下一个地址再试 */
    }
  }
  return lastBad;   // 有响应就带回，没有才返回 null（null = 真的没连上）
}

// 启动时判断 AI 模式：用户自带 API 优先；没配才走服务器共享模式
export async function checkAI() {
  if (hasByokConfig()) {
    available = true;
    modelName = byok.model;
    return {
      available: true,
      model: modelName,
      mode: 'byok',
      needsCode: false,
      reason: '已启用用户自带 API（Key 仅保存在当前标签页）'
    };
  }

  try {
    const res = await tryFetch('/api/status', { headers: headersWithCode() });
    if (!res || !res.ok) {
      available = false;
      return { available: false, model: '', mode: 'server', reason: '未检测到本地服务器，当前使用本地规则引擎' };
    }
    const d = await res.json();
    // 服务端要求访问码但本机没填 → 不要假装在 AI 模式，给出明确指引
    if (d.needsCode && !accessCode) {
      available = false;
      return {
        available: false,
        model: '',
        mode: 'server',
        reason: '需要访问码，或点右上角「API 设置」填入你自己的 AI 接口'
      };
    }
    available = !!d.available;
    modelName = d.model || '';
    return {
      available,
      model: modelName,
      mode: 'server',
      needsCode: !!d.needsCode,
      reason: d.reason || ''
    };
  } catch {
    available = false;
    return { available: false, model: '', mode: 'server', reason: '连不上本地服务器（也可点「API 设置」用自己的接口）' };
  }
}

export function isAIOn() { return available === true; }
export function aiModel() { return modelName; }

// 把上游返回的错误翻译成用户看得懂的话
export function mapError(err) {
  if (!err) return 'AI 返回内容为空';
  const s = String(err);
  if (s === 'BYOK_NOT_CONFIGURED')                return '未填写自带 API 配置（点右上角「API 设置」）';
  if (s === 'NO_BYOK_PROXY')                      return '当前服务器未开启自带 API 代理（需更新 server.js）';
  if (s === 'NOT_CONFIGURED')                     return '未配置密钥';
  if (s === 'ACCESS_CODE_INVALID' || s === 'NEED_ACCESS_CODE') return '访问码不正确或未填写（点右上角「使用说明」输入）';
  if (s === 'RATE_LIMITED')                       return '请求太频繁，请稍后再试（每 IP 有次数限制）';
  if (/failed to fetch|fetch failed|networkerror|load failed|cors/i.test(s)) {
    return '浏览器无法直连该接口（CORS/网络限制），请换 OpenAI 兼容接口或用本地代理';
  }
  if (/insufficient balance|余额/i.test(s))        return '账户余额不足';
  if (/incorrect|invalid|unauthorized|authentication|401/i.test(s)) return '密钥无效或已失效';
  if (/rate|limit|429/i.test(s))                  return '请求过于频繁，被限流';
  if (/timeout|timed out/i.test(s))               return 'AI 响应超时';
  if (/model|not found|404/i.test(s))             return '接口地址或模型名不正确（检查 Base URL / Model）';
  return `AI 调用失败（${s}）`;
}

/**
 * 发一次对话请求。
 * @returns { ok:true, content } 或 { ok:false, reason } —— 失败一定带原因，绝不静默
 */
export async function askAI(messages, temperature = 0.7, timeoutMs = 60000) {
  // 用户自带 API 优先：直接打用户自己的接口，不经共享服务器、不花服务方额度
  if (hasByokConfig()) return askByok(messages, temperature, timeoutMs);

  if (available === false) return { ok: false, reason: '未启用 AI' };

  const ctrl = new AbortController();
  // ★ 超时控制：到点直接掐断请求，避免页面一直转圈
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await tryFetch('/api/generate', {
      method: 'POST',
      headers: headersWithCode({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ messages, temperature }),
      signal: ctrl.signal
    });
    if (!res) return { ok: false, reason: '未连接到本地服务器' };
    const data = await res.json();

    if (!res.ok || !data.ok) return { ok: false, reason: mapError(data?.error) };
    const content = (data.content || '').trim();
    if (!content) return { ok: false, reason: 'AI 返回内容为空' };

    return { ok: true, content };
  } catch (e) {
    if (e.name === 'AbortError') {
      return { ok: false, reason: `AI 响应超时（超过 ${timeoutMs / 1000} 秒）` };
    }
    return { ok: false, reason: `网络请求失败（${e?.message || e}）` };
  } finally {
    clearTimeout(timer);   // 无论成败都要清掉定时器，否则会内存泄漏
  }
}

// 大模型经常把 JSON 包在 ```json ... ``` 里，还可能前后带解释文字，需要剥干净
export function cleanJson(text) {
  if (!text) return '';
  let s = String(text).trim();
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (m) s = m[1].trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  return s;
}

/**
 * aiStep —— "AI 优先 + 规则兜底"的统一执行器
 *
 * 新增：state 与 srcKey 用于把「这一步是谁算的、为什么失败」写回 state，
 *       界面才能显示明确原因，而不是悄悄降级。
 */
export async function aiStep({ buildPrompt, apply, fallback, temperature, state, srcKey }) {
  // 统一登记结果：src = 'ai' | 'rule'，fail = 失败原因（成功则为空）
  const done = (src, fail) => {
    if (state && srcKey) {
      state[srcKey] = src;
      state[srcKey + 'Fail'] = fail || '';
    }
    return src;
  };

  if (!isAIOn()) {
    fallback();
    return done('rule', '未启用 AI（未配置密钥或服务器未连接）');
  }

  // 结构化拆解任务用较低 temperature，减少模型自由发挥导致的 JSON 格式错误
  const r = await askAI(buildPrompt(), temperature ?? 0.2);

  if (!r.ok) {                       // 超时 / 余额 / 密钥 / 网络 —— 都有明确原因
    fallback();
    return done('rule', `${r.reason}，已改用本地规则`);
  }

  const raw = String(r.content || '').replace(/\s+/g, ' ').slice(0, 160);
  try {
    const data = JSON.parse(cleanJson(r.content));
    if (apply(data) !== false) return done('ai', '');
    fallback();                      // 返回了，但字段不合约定
    return done('rule', `AI 返回内容不合约定（缺少必要字段），已改用本地规则；原文：${raw}`);
  } catch {
    fallback();                      // 返回了，但不是合法 JSON
    return done('rule', `AI 返回的不是合法 JSON，已改用本地规则；原文：${raw}`);
  }
}
