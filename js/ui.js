// ============================================================
// ui.js —— 界面层（只负责"把数据画出来"）
// ------------------------------------------------------------
// type=module 的脚本自带 defer 效果：执行时 DOM 已就绪，
// 所以可以直接在顶层绑定事件。
// ============================================================
import { $, esc } from './engine.js';
/* ============================================================
   4. 渲染 & 流水线控制
   ============================================================ */
export const resultList = $('resultList');
export const emptyState = $('emptyState');
export const exportBar = $('exportBar');
export const stages = [...document.querySelectorAll('.stage')];

// 把一张卡片数据变成 HTML 塞进页面
// 卡片内部 HTML 抽成独立函数 —— 新增和"单步重跑"都要复用它
function cardHtml(card) {
  const tagsHtml = (card.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('');
  return `
    <div class="card-head">
      <span class="card-index">${card.index}</span>
      <span class="card-title">${esc(card.title)}</span>
      <button class="btn-copy" data-copy="${esc(card.prompt)}">复制</button>
      <button class="btn-copy btn-rerun">重跑此步</button>
    </div>
    <div class="card-body">${card.body}</div>
    ${tagsHtml ? `<div style="margin-top:10px">${tagsHtml}</div>` : ''}
    <div class="prompt-box">${esc(card.prompt)}</div>
  `;
}

export function addCard(card) {
  emptyState.hidden = true;
  const div = document.createElement('div');
  div.className = 'card';
  div.dataset.seg = card.seg || '';    // 批量模式：这张卡片属于第几段
  div.dataset.step = card.step || '';  // 工位号：单步重跑时用来定位
  div.innerHTML = cardHtml(card);
  resultList.appendChild(div);
}

// 单步重跑：原地替换某张卡片的内容，其余卡片不动
export function updateCard(step, seg, card) {
  const el = resultList.querySelector(`.card[data-step="${step}"][data-seg="${seg}"]`);
  if (!el) return false;
  el.innerHTML = cardHtml(card);
  return true;
}

export function setStage(n, cls) {
  const el = stages[n - 1];
  el.classList.remove('is-running');
  if (cls) el.classList.add(cls);
}

// 预计成片时长：按各段分镜脚本里的每镜 dur 汇总，显示在结果区顶部
export function renderVideoEstimate(states) {
  const box = $('videoEstimate');
  if (!box) return;
  const list = (Array.isArray(states) ? states : [states]).filter(Boolean);
  const shots = list.flatMap(s => s.shots || []);
  if (!shots.length) { box.hidden = true; return; }
  const durs = shots.map(s => Number(s.dur) || 0);
  const total = durs.reduce((a, b) => a + b, 0);
  const min = Math.min(...durs), max = Math.max(...durs);
  const text = total >= 60 ? `${Math.floor(total / 60)} 分 ${total % 60} 秒` : `${total} 秒`;
  $('veTotal').textContent = `约 ${text}`;
  $('veDetail').textContent = `${shots.length} 个镜头 · 单镜 ${min}–${max} 秒` +
    (list.length > 1 ? ` · 共 ${list.length} 段` : '') +
    '（按分镜脚本估算，最终以外部视频工具为准）';
  box.hidden = false;
}

/* ---- 提示词工坊（第 4 课新增） ---- */
export const workshop = $('workshop');
export const wsList = $('wsList');
export let lastFocused = null;   // 记住用户最后点过的输入框，插入时往它里面插

// 把工位⑤⑥生成的提示词渲染成可编辑列表
export function renderWorkshop(state) {
  const rows = [];
  state.imagePrompts.forEach(p => rows.push({
    stage: '07', group: '文生图', no: p.no, cn: p.cn, en: p.en, suffix: '', seg: p.seg
  }));
  state.videoPrompts.forEach(p => rows.push({
    stage: '08', group: '图生视频', no: p.no, cn: p.cn, en: p.en, seg: p.seg,
    suffix: '\nNegative：no flicker, no morphing, no warp, keep consistent'
  }));

  wsList.innerHTML = rows.map(r => `
    <div class="ws-item">
      <div class="ws-item-head">
        <span class="ws-badge">${r.seg ? '第' + r.seg + '段 · ' : ''}${r.group} · 镜头 ${r.no}</span>
        <button class="btn-copy">复制</button>
      </div>
      <div class="ws-cn">中文：${esc(r.cn)}</div>
      <textarea class="ws-ta" rows="3"
        data-stage="${r.stage}" data-no="${r.no}" data-seg="${r.seg || ''}"
        data-cn="${esc(r.cn)}" data-suffix="${esc(r.suffix)}">${esc(r.en)}</textarea>
    </div>
  `).join('');

  workshop.hidden = false;
  lastFocused = null;
}

// 在光标位置插入文本（核心：靠 selectionStart / selectionEnd 拿到光标位置）
export function insertAtCursor(text) {
  const ta = lastFocused;
  if (!ta) { alert('先点一下某个提示词输入框，把光标放到要插入的位置 🙂'); return; }
  const s = ta.selectionStart;      // 光标起点
  const e = ta.selectionEnd;        // 光标终点（有选中时 > 起点）
  const before = ta.value.slice(0, s);
  const after  = ta.value.slice(e);
  // 前面不是空格/逗号结尾时，自动补一个 ", "，避免出现 "rainmasterpiece" 这种粘连
  const sep = (before.length && !/[\s,]$/.test(before)) ? ', ' : '';
  const piece = sep + text;
  ta.value = before + piece + after;
  // 插完把光标放到插入内容的后面，方便连续插入
  ta.selectionStart = ta.selectionEnd = s + piece.length;
  ta.focus();
}

// 把工坊里编辑后的内容写回卡片 —— 这就是"验收标准"的保证
export function syncWorkshopToCards() {
  if (workshop.hidden) return;
  const cards = [...resultList.querySelectorAll('.card')];
  const grouped = {};
  document.querySelectorAll('.ws-ta').forEach(ta => {
    // 批量模式下有多段，所以分组键必须带上段号，否则会把第2段的内容写进第1段
    const key = `${ta.dataset.stage}|${ta.dataset.seg || ''}`;
    (grouped[key] = grouped[key] || []).push(
      `【镜头 ${ta.dataset.no}】\n中文：${ta.dataset.cn}\nEN：${ta.value}${ta.dataset.suffix || ''}`
    );
  });
  for (const [key, arr] of Object.entries(grouped)) {
    const [stage, seg] = key.split('|');
    const card = cards.find(c =>
      c.querySelector('.card-index').textContent === stage &&
      (c.dataset.seg || '') === seg
    );
    if (!card) continue;
    const text = arr.join('\n\n');
    card.querySelector('.prompt-box').textContent = text;   // 更新卡片显示
    card.querySelector('.btn-copy').dataset.copy  = text;   // 更新复制内容
  }
}

// 批量模式用：只把工位灯熄灭，不清空已产出的结果
export function resetStages() {
  stages.forEach(el => el.classList.remove('is-running', 'is-done'));
}

export function resetAll() {
  resultList.innerHTML = '';
  wsList.innerHTML = '';
  workshop.hidden = true;
  lastFocused = null;
  emptyState.hidden = false;
  exportBar.hidden = true;
  const ve = $('videoEstimate');
  if (ve) ve.hidden = true;
  stages.forEach(el => el.classList.remove('is-running', 'is-done'));
}



// 记住用户最后点过的输入框（focus 不冒泡，必须用 focusin）
wsList.addEventListener('focusin', e => {
  if (e.target.classList.contains('ws-ta')) lastFocused = e.target;
});
