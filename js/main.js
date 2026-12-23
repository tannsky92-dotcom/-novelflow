// ============================================================
// main.js —— 入口（把开关接上，串联整条流水线）
// ============================================================
import { $, sleep, esc, step1, step2, step3, step4, step5, step6, step7, step8 } from './engine.js';
import { DEMOS } from './lexicon.js';
import {
  checkAI, setAccessCode,
  getByokConfig, setByokConfig, clearByokConfig, testByokConnection
} from './llm.js';
import { loadHistory, addRecord, removeRecord, clearHistory, makeRecord } from './history.js';
import { saveTaught, getTaught } from './rules.js';
import {
  addCard, updateCard, setStage, resetAll, resetStages, renderWorkshop, renderVideoEstimate,
  syncWorkshopToCards, insertAtCursor,
  resultList, exportBar, wsList
} from './ui.js';
import { TEMPLATES } from './templates.js';
let running = false;   // 防止连点：AI 模式下一次可能要几十秒

// 八个工位函数，索引 0 对应工位①
const STEP_FNS = [step1, step2, step3, step4, step5, step6, step7, step8];

// 并行分组：同一组的工位互不依赖，可以同时请求，大幅缩短总耗时
//   ① 文本拆解是所有人的基础 → 单独先跑
//   ② 美术基调 / ③ 世界观设定 / ④ 角色设定 都只依赖① → 三者并行
//   ⑤ 剧本与对白 依赖 ①+③+④（要用到世界观和角色）→ 单独跑
//   ⑥ 分镜脚本 依赖 ⑤（按剧本拆镜头）→ 单独跑
//   ⑦ 文生图 / ⑧ 图生视频 都只依赖 ②和⑥ → 两者并行
// 原本 8 步排队，现在只要 5 个阶段
const STAGE_GROUPS = [[0], [1, 2, 3], [4], [5], [6, 7]];

// 最近一次运行的 state（每段一个），单步重跑时要靠它复算
let currentStates = [];
let currentSegCount = 1;

// 主流程：async 让"等一等"变得像写普通代码一样
async function runPipeline() {
  if (running) return;
  const raw = $('novelInput').value.trim();
  if (!raw) { alert('先在左边粘贴一段小说，或者点一个示例素材 🙂'); return; }

  running = true;
  const btn = $('btnRun');
  btn.disabled = true;
  btn.textContent = '⏳ 生成中…';
  const t0 = performance.now();   // 计时，看看整条流水线跑了多久

  try {
    resetAll();

    // 批量模式：用单独一行的 --- 分隔，可以一次跑多段小说
    const segs = splitSegments(raw);
    const tpl = currentTemplate();
    currentStates = [];          // 清空上一轮的数据
    currentSegCount = segs.length;
    const cards = [];          // 全部卡片（供历史存档）
    const imagePrompts = [];   // 各段的图片提示词，最后统一合并
    const videoPrompts = [];

    for (let s = 0; s < segs.length; s++) {
      resetStages();                       // 每段重新跑一遍工位灯
      const multi = segs.length > 1;

      // state = 流水线上的"半成品"，每个工位往里加东西
      const state = {
        raw: segs[s],
        // 模板的风格词并入基础风格 → 工位②的美术基调会自动带上它
        styleBase: [getStyle(), tpl ? tpl.styleExtra : ''].filter(Boolean).join(', '),
        styleCN: getStyleCN() + (tpl ? ` · ${tpl.name}` : ''),
        template: tpl,
        segIndex: s + 1
      };

      currentStates.push(state);   // 存起来，单步重跑要用

      // 按依赖分组跑：组内并行，组间串行
      for (const group of STAGE_GROUPS) {
        const rs = await Promise.all(group.map(async i => {
          setStage(i + 1, 'is-running');           // 同组工位同时亮起
          const card = await STEP_FNS[i](state);   // ★ 并行等待，不再一个一个排队
          setStage(i + 1, 'is-done');
          return { i, card };
        }));
        rs.sort((a, b) => a.i - b.i);              // 保证卡片顺序仍是 ①→⑥
        for (const { i, card } of rs) {
          if (multi) card.title = `第${s + 1}段 · ${card.title}`;
          card.seg = state.segIndex;               // 段号：导出同步时对得上号
          card.step = i + 1;                       // 工位号：单步重跑靠它定位
          cards.push(card);
          addCard(card);
        }
        await sleep(120);                          // 留一点视觉节奏
      }

      // 给本段的提示词打上段号，工坊里才能区分是哪一段的
      (state.imagePrompts || []).forEach(p => { p.seg = state.segIndex; });
      (state.videoPrompts || []).forEach(p => { p.seg = state.segIndex; });
      imagePrompts.push(...(state.imagePrompts || []));
      videoPrompts.push(...(state.videoPrompts || []));
    }

    renderWorkshop({ imagePrompts, videoPrompts });
    renderVideoEstimate(currentStates);
    exportBar.hidden = false;

    // 存一条历史记录（localStorage），并刷新左侧列表
    addRecord(makeRecord({
      raw,
      styleCN: getStyleCN() + (tpl ? ` · ${tpl.name}` : ''),
      cards,
      state: { imagePrompts, videoPrompts }
    }));
    renderHistory();

    console.log(`⏱ 流水线耗时 ${((performance.now() - t0) / 1000).toFixed(1)} 秒`);
    // 存到全局变量：按 F12 打开控制台，输入 __STATE 回车可查看完整数据结构
    // （原来是 state，但 state 定义在循环内部，这里取不到，会抛 ReferenceError —— 已改为数组）
    window.__STATE = currentStates;
  } finally {
    // finally：无论成功还是报错，都把按钮恢复原样（很重要的健壮性习惯）
    running = false;
    btn.disabled = false;
    btn.textContent = '▶ 运行流水线';
  }
}

/* ---- 单步重跑：只重算某一个工位，其余结果原样保留 ---- */
async function rerunStep(step, seg) {
  if (running) return;
  const state = currentStates.find(s => s.segIndex === seg);
  if (!state) { alert('找不到这一步的运行数据，请重新运行整条流水线'); return; }

  running = true;
  setStage(step, 'is-running');
  try {
    const card = await STEP_FNS[step - 1](state);
    setStage(step, 'is-done');
    card.seg = seg;
    card.step = step;
    if (currentSegCount > 1) card.title = `第${seg}段 · ${card.title}`;
    updateCard(step, seg, card);
    renderVideoEstimate(currentStates);
  } finally {
    running = false;
  }
}

// 事件委托：点任一卡片上的「重跑此步」
resultList.addEventListener('click', e => {
  const btn = e.target.closest('.btn-rerun');
  if (!btn) return;
  const el = btn.closest('.card');
  rerunStep(Number(el.dataset.step), Number(el.dataset.seg || 1));
});

/* ============================================================
   5. 事件绑定（把开关接上）
   ============================================================ */

// 风格选择：事件委托 —— 只给父容器装一个开关
$('styleGroup').addEventListener('click', e => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  [...$('styleGroup').children].forEach(c => c.classList.remove('is-active'));
  btn.classList.add('is-active');   // CSS 里的放大动画会自动触发
});

// 模板市场：一键切换整套提示词策略
$('tplGroup').addEventListener('click', e => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  [...$('tplGroup').children].forEach(c => c.classList.remove('is-active'));
  btn.classList.add('is-active');
});

// 示例素材：点一下自动填入文本框
$('demoGroup').addEventListener('click', e => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  $('novelInput').value = DEMOS[btn.dataset.demo] || '';
});

// 批量模式：按单独一行的 --- 或 === 切分成多段
function splitSegments(text) {
  const parts = text
    .split(/\n\s*-{3,}\s*\n|\n\s*={3,}\s*\n/g)
    .map(s => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text];   // 没分隔符就当成一段
}

// 当前选中的模板（选了"不使用"就返回 null）
function currentTemplate() {
  const el = $('tplGroup')?.querySelector('.chip.is-active');
  const id = el?.dataset.tpl;
  return id ? TEMPLATES.find(t => t.id === id) : null;
}

function getStyle() {
  return $('styleGroup').querySelector('.chip.is-active')?.dataset.value || 'cinematic realistic';
}
function getStyleCN() {
  return $('styleGroup').querySelector('.chip.is-active')?.textContent || '电影写实';
}

$('btnRun').addEventListener('click', runPipeline);

// 复制文本：优先用现代 API，失败则回退到隐藏输入框的老办法
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
}

// 复制：同样是事件委托，动态生成的按钮也能用
resultList.addEventListener('click', async e => {
  const btn = e.target.closest('.btn-copy');
  if (!btn) return;
  await copyText(btn.dataset.copy || '');
  const old = btn.textContent;
  btn.textContent = '已复制 ✓';
  setTimeout(() => { btn.textContent = old; }, 1200);
});

/* ---- 工坊的三个事件（第 4 课新增） ---- */

// ① 点一键插入按钮 → 插到最后聚焦的输入框光标处
$('wsTools').addEventListener('click', e => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  insertAtCursor(btn.dataset.insert);
});

// ② 记住用户最后点过哪个输入框 —— 这段已移到 ui.js（因为 lastFocused 变量在那里）
//    注意：focus 事件不冒泡，所以要用 focusin（它会冒泡到父容器）

// ③ 工坊里的复制按钮：读取同一格里 textarea 的"当前值"（编辑后的是最新的）
wsList.addEventListener('click', async e => {
  const btn = e.target.closest('.btn-copy');
  if (!btn) return;
  const ta = btn.closest('.ws-item').querySelector('.ws-ta');
  await copyText(ta.value);
  btn.textContent = '已复制 ✓';
  setTimeout(() => { btn.textContent = '复制'; }, 1200);
});

// 下载文件的通用函数：把字符串变成文件让用户下载
function download(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// 导出：把 6 张卡片的提示词拼成一个文件
function exportAs(type) {
  syncWorkshopToCards();   // ★ 先把工坊里编辑过的内容同步回卡片，保证导出的是最新版
  const cards = [...resultList.querySelectorAll('.card')];
  if (!cards.length) { alert('还没有产出，先运行流水线'); return; }
  const data = cards.map(c => ({
    title: c.querySelector('.card-title').textContent,
    prompt: c.querySelector('.prompt-box').textContent,
  }));
  if (type === 'json') {
    download('novelflow-prompts.json', JSON.stringify(data, null, 2));
  } else {
    const md = data.map(d => `## ${d.title}\n\n\`\`\`\n${d.prompt}\n\`\`\`\n`).join('\n');
    download('novelflow-prompts.md', `# NovelFlow 提示词包\n\n${md}`);
  }
}

$('btnCopyAll').addEventListener('click', () => {
  syncWorkshopToCards();   // ★ 同样先同步
  const all = [...resultList.querySelectorAll('.prompt-box')].map(e => e.textContent).join('\n\n' + '─'.repeat(40) + '\n\n');
  navigator.clipboard.writeText(all).then(() => alert('全部提示词已复制到剪贴板'));
});
$('btnExportMd').addEventListener('click', () => exportAs('md'));
$('btnExportJson').addEventListener('click', () => exportAs('json'));

// 说明弹窗开关
$('btnHelp').addEventListener('click', () => { $('helpModal').hidden = false; });
$('btnCloseHelp').addEventListener('click', () => { $('helpModal').hidden = true; });
$('helpModal').addEventListener('click', e => { if (e.target.id === 'helpModal') $('helpModal').hidden = true; });

/* ---- 用户自带 API（BYOK）：优先于共享访问码 ---- */
function fillApiForm() {
  const cfg = getByokConfig();
  $('apiBaseUrl').value = cfg.baseUrl;
  $('apiModel').value = cfg.model;
  $('apiKey').value = cfg.apiKey;
}
function currentApiForm() {
  return {
    baseUrl: $('apiBaseUrl').value.trim(),
    model: $('apiModel').value.trim(),
    apiKey: $('apiKey').value.trim()
  };
}
$('btnApi').addEventListener('click', () => {
  fillApiForm();
  $('apiModal').hidden = false;
});
$('btnCloseApi').addEventListener('click', () => { $('apiModal').hidden = true; });
$('apiModal').addEventListener('click', e => { if (e.target.id === 'apiModal') $('apiModal').hidden = true; });

$('btnSaveApi').addEventListener('click', async () => {
  const ok = setByokConfig(currentApiForm());
  if (!ok) {
    $('apiMsg').textContent = '请填完 API Key、Base URL 和模型名';
    return;
  }
  $('apiMsg').textContent = '已保存，正在刷新状态…';
  const info = await checkAI();
  renderBadge(info);
  $('apiMsg').textContent = info.available
    ? `✓ 已启用自带 API · ${info.model}`
    : (info.reason || '已保存，但仍未启用');
});

$('btnTestApi').addEventListener('click', async () => {
  const ok = setByokConfig(currentApiForm());
  if (!ok) {
    $('apiMsg').textContent = '请填完 API Key、Base URL 和模型名';
    return;
  }
  $('apiMsg').textContent = '正在用一条短消息测试…';
  const r = await testByokConnection(12000);
  renderBadge(await checkAI());
  $('apiMsg').textContent = r.ok
    ? '✓ 调用成功，自带 API 已可用'
    : (r.reason || '测试失败，请检查配置');
});

$('btnClearApi').addEventListener('click', async () => {
  clearByokConfig();
  $('apiKey').value = '';
  $('apiMsg').textContent = '已清除自带 API，恢复服务器/本地规则模式';
  renderBadge(await checkAI());
});

/* ---- 词组标注（教好的词，第 4 次实验新增） ---- */

// 弹窗开关：内嵌 词组标注工具.html
$('btnAnnotate').addEventListener('click', () => { $('annotateModal').hidden = false; });
$('btnCloseAnnotate').addEventListener('click', () => { $('annotateModal').hidden = true; });
$('annotateModal').addEventListener('click', e => { if (e.target.id === 'annotateModal') $('annotateModal').hidden = true; });

// 顶栏按钮显示已收录数量，收过词一眼能看到
function renderTaughtCount() {
  const n = getTaught().length;
  $('btnAnnotate').textContent = n ? `词组标注(${n})` : '词组标注';
}

// 标注工具点「生成条目文件」后自动把词送回来（postMessage）
window.addEventListener('message', e => {
  const d = e.data;
  if (!d || d.type !== 'nf-taught-rules' || !Array.isArray(d.rules)) return;
  saveTaught(d.rules);   // 结构过滤在 saveTaught 里统一做
  renderTaughtCount();
  const st = $('taughtStatus');
  if (st) st.textContent = `　✓ 已收录 ${getTaught().length} 条，本地规则模式即刻生效`;
});
renderTaughtCount();

/* ---- 历史记录（第 6 课新增） ---- */

// 渲染左侧的历史列表
function renderHistory() {
  const list = loadHistory();
  const box = $('histList');
  if (!list.length) {
    box.innerHTML = '<div class="hist-empty">还没有记录，跑一次流水线就有了</div>';
    return;
  }
  box.innerHTML = list.map(r => `
    <div class="hist-item">
      <div class="hist-main">
        <div class="hist-title" title="${esc(r.title)}">${esc(r.title)}</div>
        <div class="hist-meta">${esc(r.time)} · ${esc(r.styleCN)}</div>
      </div>
      <button class="hist-btn" data-load="${r.id}">载入</button>
      <button class="hist-btn" data-del="${r.id}">删除</button>
    </div>
  `).join('');
}

// 载入一条历史：把卡片和提示词工坊一起还原
function loadRecord(id) {
  const rec = loadHistory().find(r => r.id === Number(id));
  if (!rec) return;
  resetAll();
  $('novelInput').value = rec.raw || '';               // 回填原文
  rec.cards.forEach(c => addCard(c));                  // 重建 6 张卡片
  renderWorkshop({ imagePrompts: rec.imagePrompts, videoPrompts: rec.videoPrompts });
  exportBar.hidden = false;
}

// 事件委托：载入 / 删除
$('histList').addEventListener('click', e => {
  const btn = e.target.closest('.hist-btn');
  if (!btn) return;
  if (btn.dataset.load) loadRecord(btn.dataset.load);
  if (btn.dataset.del) { removeRecord(Number(btn.dataset.del)); renderHistory(); }
});

$('btnClearHist').addEventListener('click', () => {
  if (!confirm('确定清空全部历史记录？此操作不可恢复。')) return;
  clearHistory();
  renderHistory();
});

/* ---- 启动时探测 AI 是否可用，并在顶栏显示模式徽章 ---- */
function renderBadge(info) {
  const badge = $('modeBadge');
  if (info.available) {
    const label = info.mode === 'byok' ? '自带 API' : 'AI 模式';
    badge.textContent = `🟢 ${label} · ${info.model}`;
    badge.classList.add('is-ai');
    badge.title = info.mode === 'byok'
      ? '使用你自己的 API Key，不消耗网页提供方的额度'
      : '已连接服务器代理的大模型，输出由 AI 生成';
  } else {
    badge.textContent = '⚪ 本地规则模式';
    badge.classList.remove('is-ai');
    badge.title = info.reason || '未配置 API Key，当前使用本地规则引擎';
  }
}

// 访问码：只存在本机浏览器，不写进网页代码（共享码由服务提供方给）
$('accessCode').value = localStorage.getItem('nf_access_code') || '';
$('btnSaveCode').addEventListener('click', async () => {
  const code = $('accessCode').value.trim();
  localStorage.setItem('nf_access_code', code);
  setAccessCode(code);
  $('codeMsg').textContent = '正在连接…';
  const info = await checkAI();
  renderBadge(info);
  $('codeMsg').textContent = info.available
    ? '✓ 连接成功'
    : (info.reason || '未能连接，仍可用本地规则');
});

(async function init() {
  renderHistory();          // 先把历史列表画出来
  fillApiForm();            // 恢复当前标签页内已填的自带 API 配置
  const savedCode = localStorage.getItem('nf_access_code') || '';
  if (savedCode) setAccessCode(savedCode);
  renderBadge(await checkAI());
})();
