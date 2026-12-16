// ============================================================
// templates.js —— 提示词模板市场（第 7 课新增）
// ------------------------------------------------------------
// 和 lexicon.js / prompts.js 并列，三个文件各管一件事：
//   lexicon.js   画面词汇（说什么）
//   prompts.js   说话方式（怎么说）
//   templates.js 整体策略（往哪个方向说）
//
// 一套模板 = 一组"策略参数"，一键切换整条流水线的倾向：
//   styleExtra   追加到美术基调里的风格词
//   promptExtra  追加到每条文生图提示词里的词
//   durBias      镜头时长偏好：-1 变快（预告片），+1 变慢（纪录片）
// ============================================================

export const TEMPLATES = [
  {
    id: 'trailer',
    name: '电影预告片',
    desc: '大场面、强对比、快节奏',
    styleExtra: 'epic scale, dramatic contrast, anamorphic lens flare, blockbuster color grade',
    promptExtra: 'dramatic composition, epic atmosphere',
    durBias: -1
  },
  {
    id: 'shorts',
    name: '短视频快节奏',
    desc: '主体突出、色彩饱和、节奏紧凑',
    styleExtra: 'punchy saturated colors, high key lighting, clean uncluttered background',
    promptExtra: 'eye-catching subject, centered composition, scroll-stopping visual',
    durBias: -1
  },
  {
    id: 'guofeng',
    name: '国风 MV',
    desc: '水墨质感、留白意境、舒缓',
    styleExtra: 'ink wash texture, misty atmosphere, soft diffused light, traditional chinese palette',
    promptExtra: 'poetic atmosphere, negative space, elegant composition',
    durBias: 1
  },
  {
    id: 'doc',
    name: '纪录片',
    desc: '自然光、手持感、真实克制',
    styleExtra: 'natural available light, handheld realism, muted documentary color grade',
    promptExtra: 'candid realistic moment, unposed, observational',
    durBias: 1
  }
];
