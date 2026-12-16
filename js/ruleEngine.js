// ============================================================
// ruleEngine.js —— 通用打分引擎（P0）
// ------------------------------------------------------------
// 取代 matchLex 的字面 includes 命中制（问题：上海→海 误命中、
// 「看」这类高频词全平权）。核心逻辑：
//   1. 加权：每条规则带 weight(1~3)，得分 = weight × 位置系数
//   2. 排除：规则带 exclude 词表，排除短语包含命中词时不计
//      （如「上海」包含「海」→ 海不算命中）
//   3. 位置：pos = any / head(开头两句×1.5) / tail(末尾两句×1.2)
//   4. 合并：多条规则命中同一画面 → 分数相加、命中词合并
//   5. 排序：得分优先；同分按规则文件顺序（结果确定，可回归）
//   6. 置信：得分 ≥2 → strong(原文依据)；<2 → weak(推演，弱信号)
// 纯逻辑、零依赖；函数名带 re 前缀，避免打包合并作用域撞名。
// ============================================================

// 句子区间（字符下标），供位置系数判断「开头两句/末尾两句」
function reSentSpans(text) {
  const spans = []; let start = 0;
  for (let i = 0; i < text.length; i++) {
    if ('。！？!?；;\n'.includes(text[i])) {
      if (i > start) spans.push([start, i + 1]);
      start = i + 1;
    }
  }
  if (start < text.length) spans.push([start, text.length]);
  return spans;
}

// 单条规则的命中判定：返回 { words, coef } 或 null
function reHitRule(rule, text, spans) {
  // 排除短语的所有出现区间（如「上海」在文中的位置）
  const exOcc = [];
  (rule.exclude || []).forEach(ex => {
    let i = text.indexOf(ex);
    while (i >= 0) { exOcc.push([i, i + ex.length]); i = text.indexOf(ex, i + 1); }
  });
  // 命中词判定：该词的任一出现落在排除区间之外才算有效
  //（只排除真被包含的情况：「两军对垒」的「军」不受「将军」影响，「上海」的「海」被排除）
  const words = (rule.patterns || []).filter(p => {
    let i = text.indexOf(p);
    while (i >= 0) {
      const inside = exOcc.some(([a, b]) => i >= a && i < b);
      if (!inside) return true;
      i = text.indexOf(p, i + 1);
    }
    return false;
  });
  if (!words.length) return null;

  const pos = rule.pos || 'any';
  if (pos === 'any') return { words, coef: 1 };

  // head / tail 需要知道最早命中位置落在哪个句子区间
  let firstIdx = -1;
  for (const p of words) {
    const i = text.indexOf(p);
    if (i >= 0 && (firstIdx < 0 || i < firstIdx)) firstIdx = i;
  }
  if (!spans.length) return { words, coef: 1 };

  if (pos === 'head') {
    const headEnd = spans[Math.min(1, spans.length - 1)][1];   // 前两句结束处
    return firstIdx < headEnd ? { words, coef: 1.5 } : null;
  }
  if (pos === 'tail') {
    const tailStart = spans[Math.max(0, spans.length - 2)][0]; // 末两句开始处
    return firstIdx >= tailStart ? { words, coef: 1.2 } : null;
  }
  return { words, coef: 1 };
}

/**
 * 打分主入口：文本 + 维度 + 规则集 → 排好序的命中条目
 * 返回 [{ id, out, words, score, tier }]，tier: 'strong' | 'weak'
 */
export function reScoreRules(text, dim, rules) {
  const t = String(text || '');
  if (!t) return [];
  const spans = reSentSpans(t);
  const merged = new Map();   // out → 合并条目

  (rules || []).forEach((rule, idx) => {
    if (!rule || rule.dim !== dim || !rule.out) return;
    const hit = reHitRule(rule, t, spans);
    if (!hit) return;
    const gain = (rule.weight || 1) * hit.coef;
    const cur = merged.get(rule.out);
    if (cur) {
      cur.score += gain;                                   // 同一画面多条命中 → 分数相加
      hit.words.forEach(w => { if (!cur.words.includes(w)) cur.words.push(w); });
    } else {
      merged.set(rule.out, { id: rule.id, out: rule.out, words: hit.words.slice(), score: gain, order: idx });
    }
  });

  const list = [...merged.values()];
  // 阈值过滤：泛词单命中（weight 1、无位置加成）→ 得分 1 < 1.5 → 不输出
  //（方案第五节：分数低于阈值不输出；这正是「看/说/光」不再污染画面的机制）
  const kept = list.filter(e => e.score >= 1.5);
  kept.sort((a, b) => b.score - a.score || a.order - b.order);   // 同分按文件顺序，结果确定
  kept.forEach(e => { e.tier = e.score >= 2 ? 'strong' : 'weak'; });  // ≥2 原文依据档；1.5~2 推演档
  return kept;
}

/**
 * 单个中文标签 → 英文画面（AI 模式把模型吐出的关键词翻译成英文时用）
 * 优先更具体的词（匹配部分越长越优先）；规则集顺序靠前者优先（教过的词排最前）
 * 返回英文串；翻不出返回空串
 */
export function reTagToEn(tag, dim, rules) {
  const k = String(tag || '').trim();
  if (!k) return '';
  let best = null;
  (rules || []).forEach(rule => {
    if (!rule || rule.dim !== dim || !rule.out) return;
    const hit = (rule.patterns || []).filter(p => {
      if (p === k) return true;
      if (!k.includes(p)) return false;
      return !(rule.exclude || []).some(ex => ex.includes(p) && k.includes(ex));
    });
    if (!hit.length) return;
    const spec = Math.max(...hit.map(p => p.length));
    if (!best || spec > best.spec) best = { out: rule.out, spec };
  });
  return best ? best.out : '';
}
