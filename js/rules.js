// ============================================================
// rules.js —— 教好的词（词组标注工具 → 本地规则引擎）
// ------------------------------------------------------------
// 来源：主网页里打开「词组标注」弹窗，工具里保存词组后点
//       「生成条目文件」，会自动送回主程序存进浏览器；
// 本地规则模式生成时优先使用这里教过的词，再查内置词典。
// ============================================================
const TAUGHT_KEY = 'nf_taught_rules_v1';   // 命名避开 history.js 的 KEY（打包成单文件后同作用域）

// 读出全部教过的条目 [{ id, dim, patterns, weight, pos, out, note }]
export function getTaught() {
  try { return JSON.parse(localStorage.getItem(TAUGHT_KEY) || '[]'); } catch (e) { return []; }
}
export function saveTaught(rules) {
  // 入库前统一过滤：缺类别、词组不是数组、没有英文画面的条目一律不收
  const clean = (Array.isArray(rules) ? rules : [])
    .filter(r => r && r.dim && Array.isArray(r.patterns) && r.out);
  localStorage.setItem(TAUGHT_KEY, JSON.stringify(clean));
}

// 把教过的词转成词库同款格式 [[关键词数组, 英文画面描述], ...]
// 教过的排前面：同样的关键词，教过的说法优先于内置词典
export function withTaught(table, dim) {
  const t = getTaught()
    .filter(r => r && r.dim === dim && Array.isArray(r.patterns) && r.out)
    .map(r => [r.patterns, r.out]);
  return t.length ? t.concat(table) : table;
}

// 非「场景描写」类教过的词（人物 / 题材 / 叙事 / 对话…）：
// 命中原文时把英文画面并进整体风格串，让每个类别的教词都有去处
export function taughtStyleHits(text) {
  if (!text) return [];
  return getTaught()
    .filter(r => r && r.dim !== 'scene' && Array.isArray(r.patterns) && r.out)
    .filter(r => r.patterns.some(k => text.includes(k)))
    .map(r => r.out);
}

/* ============================================================
   基础规则数据（P0 打分引擎版）
   ------------------------------------------------------------
   由 lexicon.js 三个词表规则化而来，格式：
   { id, dim, patterns, weight(1~3), pos, out, exclude?, note? }
   weight：3=特征鲜明的词族  2=常规  1=高频泛词（弱信号→标「推演」）
   exclude：误命中排除词（如「上海」包含「海」→ 海不算命中）
   ============================================================ */
export const RULES_VERSION = 'p0-2026-12-03';

export const BASE_RULES = [
  // —— 场景描写 scene ——
  { id: 'sc-rain',    dim: 'scene', patterns: ['雨','大雨','暴雨','雨夜'],              weight: 2, pos: 'any', out: 'heavy rain, rain streaks, wet ground, puddle reflections', note: '雨族场景' },
  { id: 'sc-snow',    dim: 'scene', patterns: ['雪','雪花'],                            weight: 2, pos: 'any', out: 'falling snow, snow-covered ground, cold breath mist' },
  { id: 'sc-night',   dim: 'scene', patterns: ['夜','夜晚','深夜','夜里'],              weight: 2, pos: 'any', out: 'night time, deep shadows, moonlight' },
  { id: 'sc-alley',   dim: 'scene', patterns: ['巷','小巷','胡同','巷口'],              weight: 3, pos: 'any', out: 'narrow old alley, cramped depth, peeling walls' },
  { id: 'sc-neon',    dim: 'scene', patterns: ['霓虹','灯牌','招牌','广告'],            weight: 3, pos: 'any', out: 'neon signs, colorful glow, light reflections' },
  { id: 'sc-city',    dim: 'scene', patterns: ['城','城市','街道','高楼'],              weight: 2, pos: 'any', out: 'modern city street, tall buildings, depth of field' },
  { id: 'sc-desert',  dim: 'scene', patterns: ['沙漠','沙','戈壁','黄沙'],              weight: 3, pos: 'any', out: 'desert dunes, sandstorm haze', exclude: ['沙场'], note: '沙场是战场不是沙漠' },
  { id: 'sc-palace',  dim: 'scene', patterns: ['殿','宫殿','宫廷','王府'],              weight: 3, pos: 'any', out: 'ancient palace, red pillars, incense smoke' },
  { id: 'sc-mount',   dim: 'scene', patterns: ['山','山峰','悬崖','崖'],                weight: 2, pos: 'any', out: 'mountain peaks, sea of clouds' },
  { id: 'sc-sea',     dim: 'scene', patterns: ['海','浪','船','海岸'],                  weight: 2, pos: 'any', out: 'ocean waves, wide horizon', exclude: ['上海'], note: '方案点名误命中：上海→海' },
  { id: 'sc-forest',  dim: 'scene', patterns: ['森林','林','树','竹林'],                weight: 2, pos: 'any', out: 'dense forest, god rays through leaves' },
  { id: 'sc-space',   dim: 'scene', patterns: ['星','太空','飞船','宇宙','舱'],         weight: 3, pos: 'any', out: 'spaceship cabin, starfield, HUD glow', exclude: ['明星','船舱','客舱'], note: '方案点名误命中：明星→星；船舱≠太空舱' },
  { id: 'sc-indoor',  dim: 'scene', patterns: ['咖啡','办公室','房间','屋内','屋'],     weight: 2, pos: 'any', out: 'indoor interior, warm practical light' },
  { id: 'sc-battle',  dim: 'scene', patterns: ['战场','沙场','军','营'],                weight: 3, pos: 'any', out: 'battlefield, dust, banners, smoke', exclude: ['将军'], note: '将军≠军队阵前' },
  { id: 'sc-class',   dim: 'scene', patterns: ['教室','课桌','黑板','讲台'],            weight: 3, pos: 'any', out: 'classroom interior, wooden desks in rows, chalk dust floating in sunbeams, green blackboard' },
  { id: 'sc-field',   dim: 'scene', patterns: ['操场','跑道','球场','田径'],            weight: 3, pos: 'any', out: 'school playground, red running track, green field, afternoon golden sunlight' },
  { id: 'sc-library', dim: 'scene', patterns: ['图书馆','书架','自习','阅览'],          weight: 3, pos: 'any', out: 'library interior, tall wooden bookshelves, warm reading lamps, floating dust motes' },
  { id: 'sc-roof',    dim: 'scene', patterns: ['天台','楼顶','屋顶'],                   weight: 3, pos: 'any', out: 'school rooftop, metal railing, water tank, sunset city skyline, gentle wind' },
  { id: 'sc-sakura',  dim: 'scene', patterns: ['樱花','樱花道','花瓣','春天'],          weight: 3, pos: 'any', out: 'cherry blossom path, falling pink petals, flower canopy overhead, soft spring light' },

  // —— 情绪光影 emotion ——
  { id: 'em-tense',  dim: 'emotion', patterns: ['紧张','危险','危急','窒息'],            weight: 3, pos: 'any', out: 'tense atmosphere, high contrast, cold color grade' },
  { id: 'em-sad',    dim: 'emotion', patterns: ['悲伤','失落','孤独','寂寞','哭'],       weight: 2, pos: 'any', out: 'melancholic, desaturated, soft shadows' },
  { id: 'em-anger',  dim: 'emotion', patterns: ['愤怒','怒','战','杀','恨'],             weight: 2, pos: 'any', out: 'intense, harsh red rim light, dramatic' },
  { id: 'em-gentle', dim: 'emotion', patterns: ['温柔','安静','平静','暖'],              weight: 2, pos: 'any', out: 'soft warm light, gentle, calm' },
  { id: 'em-myst',   dim: 'emotion', patterns: ['神秘','诡异','恐惧','怕','阴'],         weight: 3, pos: 'any', out: 'mysterious, heavy fog, low key lighting, eerie' },
  { id: 'em-hope',   dim: 'emotion', patterns: ['希望','光','温暖','笑'],                weight: 1, pos: 'any', out: 'warm golden hour, hopeful, uplifting', note: '「光」高频泛词：弱信号，标推演' },

  // —— 动作运镜 action ——
  { id: 'ac-run',   dim: 'action', patterns: ['跑','冲','奔','追'],              weight: 3, pos: 'any', out: 'tracking shot, fast camera movement' },
  { id: 'ac-look',  dim: 'action', patterns: ['看','望','凝视','盯','望向'],     weight: 1, pos: 'any', out: 'slow push in, focus pull', note: '「看」高频泛词：不再让每个镜头都推近' },
  { id: 'ac-turn',  dim: 'action', patterns: ['转身','回头','回身'],             weight: 3, pos: 'any', out: 'camera orbit around subject' },
  { id: 'ac-walk',  dim: 'action', patterns: ['走','漫步','踱','踏入'],          weight: 2, pos: 'any', out: 'follow shot, steady movement' },
  { id: 'ac-stand', dim: 'action', patterns: ['站','立','停'],                   weight: 1, pos: 'any', out: 'static locked shot' },
  { id: 'ac-fight', dim: 'action', patterns: ['打','挥','砍','攻击','交手','拔'], weight: 3, pos: 'any', out: 'handheld shake, dynamic angle' },
  { id: 'ac-fly',   dim: 'action', patterns: ['飞','升','坠','跃'],              weight: 2, pos: 'any', out: 'crane shot, vertical camera movement' },
  { id: 'ac-talk',  dim: 'action', patterns: ['说','道','低声','喊','问'],       weight: 1, pos: 'any', out: 'subtle camera drift', note: '「说/道」高频泛词：弱信号' },
];

// 某个维度的完整规则集：教过的词（人定的，排最前）+ 基础规则
export function rulesForDim(dim) {
  const taught = getTaught()
    .filter(r => r && r.dim === dim && Array.isArray(r.patterns) && r.out)
    .map((r, i) => ({
      id: 'taught-' + r.id, dim: r.dim,
      patterns: r.patterns, weight: Math.max(2, r.weight || 2),
      pos: r.pos || 'any', out: r.out, note: '使用者教过的词'
    }));
  return taught.concat(BASE_RULES.filter(r => r.dim === dim));
}
