// ============================================================
// history.js —— 历史记录（第 6 课新增）
// ------------------------------------------------------------
// 术语：localStorage —— 浏览器自带的小仓库，存在用户电脑里，
//   关掉浏览器也不会丢。容量约 5MB，只能存字符串。
//   它和服务器无关，所以刷新页面、下次打开都还在。
// ============================================================

const KEY = 'novelflow_history_v1';
const MAX = 20;   // 最多留 20 条，防止撑爆 5MB 配额

export function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];   // 数据损坏就当没有，绝不让页面崩掉
  }
}

function save(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    // 最常见的原因：超出容量配额
    console.warn('[history] 保存失败（可能是容量已满）', e);
    return false;
  }
}

// 新增一条（新的排在最前面）
export function addRecord(record) {
  const list = loadHistory();
  list.unshift(record);
  const cut = list.slice(0, MAX);
  save(cut);
  return cut;
}

export function removeRecord(id) {
  const list = loadHistory().filter(r => r.id !== id);
  save(list);
  return list;
}

export function clearHistory() {
  save([]);
  return [];
}

// 生成一条记录：只存"能还原界面"的最小数据
export function makeRecord({ raw, styleCN, cards, state }) {
  return {
    id: Date.now(),
    time: new Date().toLocaleString('zh-CN', { hour12: false }),
    title: raw.slice(0, 18) + (raw.length > 18 ? '…' : ''),
    raw,        // 原文，载入时回填到输入框
    styleCN,
    cards,                                   // 6 张卡片的完整数据
    imagePrompts: state.imagePrompts || [],  // 用于重建提示词工坊
    videoPrompts: state.videoPrompts || []
  };
}
