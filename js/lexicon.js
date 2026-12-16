// ============================================================
// lexicon.js —— 词典库（本项目的"AI 大脑"）
// ------------------------------------------------------------
// 这是你以后最常改的文件：加词条 = 训练你自己的 AI。
// 纯数据，不依赖任何其他文件。
// ============================================================
/* ============================================================
   1. 词典 & 模板库 —— 这是本项目的"AI 大脑"
   ------------------------------------------------------------
   思路：AI 其实做的是"匹配 + 重组"。
   我们用一个「中文关键词 → 英文画面描述」的词典来模拟这件事。
   你在第 4 课会亲手扩充这个词典，那就是在做"提示词工程"。
   ============================================================ */

// 场景词库：中文关键词 → 英文画面元素
export const LEX_SCENE = [
  [['雨','大雨','暴雨','雨夜'],   'heavy rain, rain streaks, wet ground, puddle reflections'],
  [['雪','雪花'],                 'falling snow, snow-covered ground, cold breath mist'],
  [['夜','夜晚','深夜','夜里'],   'night time, deep shadows, moonlight'],
  [['巷','小巷','胡同','巷口'],   'narrow old alley, cramped depth, peeling walls'],
  [['霓虹','灯牌','招牌','广告'], 'neon signs, colorful glow, light reflections'],
  [['城','城市','街道','高楼'],   'modern city street, tall buildings, depth of field'],
  [['沙漠','沙','戈壁','黄沙'],   'desert dunes, sandstorm haze'],
  [['殿','宫殿','宫廷','王府'],   'ancient palace, red pillars, incense smoke'],
  [['山','山峰','悬崖','崖'],     'mountain peaks, sea of clouds'],
  [['海','浪','船','海岸'],       'ocean waves, wide horizon'],
  [['森林','林','树','竹林'],     'dense forest, god rays through leaves'],
  [['星','太空','飞船','宇宙','舱'], 'spaceship cabin, starfield, HUD glow'],
  [['咖啡','办公室','房间','屋内','屋'], 'indoor interior, warm practical light'],
  [['战场','沙场','军','营'],     'battlefield, dust, banners, smoke'],

  // —— 校园青春（第 4 课新增）——
  [['教室','课桌','黑板','讲台'],  'classroom interior, wooden desks in rows, chalk dust floating in sunbeams, green blackboard'],
  [['操场','跑道','球场','田径'],  'school playground, red running track, green field, afternoon golden sunlight'],
  [['图书馆','书架','自习','阅览'], 'library interior, tall wooden bookshelves, warm reading lamps, floating dust motes'],
  [['天台','楼顶','屋顶'],         'school rooftop, metal railing, water tank, sunset city skyline, gentle wind'],
  [['樱花','樱花道','花瓣','春天'], 'cherry blossom path, falling pink petals, flower canopy overhead, soft spring light'],
];

// 情绪词库：中文情绪 → 英文光影色调（这决定画面的"情绪"）
export const LEX_EMOTION = [
  [['紧张','危险','危急','窒息'], 'tense atmosphere, high contrast, cold color grade'],
  [['悲伤','失落','孤独','寂寞','哭'], 'melancholic, desaturated, soft shadows'],
  [['愤怒','怒','战','杀','恨'],   'intense, harsh red rim light, dramatic'],
  [['温柔','安静','平静','暖'],    'soft warm light, gentle, calm'],
  [['神秘','诡异','恐惧','怕','阴'], 'mysterious, heavy fog, low key lighting, eerie'],
  [['希望','光','温暖','笑'],      'warm golden hour, hopeful, uplifting'],
];

// 动作词库：中文动作 → 英文运镜方式
export const LEX_ACTION = [
  [['跑','冲','奔','追'],          'tracking shot, fast camera movement'],
  [['看','望','凝视','盯','望向'], 'slow push in, focus pull'],
  [['转身','回头','回身'],         'camera orbit around subject'],
  [['走','漫步','踱','踏入'],      'follow shot, steady movement'],
  [['站','立','停'],               'static locked shot'],
  [['打','挥','砍','攻击','交手','拔'], 'handheld shake, dynamic angle'],
  [['飞','升','坠','跃'],          'crane shot, vertical camera movement'],
  [['说','道','低声','喊','问'],   'subtle camera drift'],
];

// 景别库（镜头离多远）：从远到近
export const SHOT_SIZES = [
  { cn:'大远景', en:'extreme wide shot' },
  { cn:'远景',   en:'wide shot' },
  { cn:'全景',   en:'full shot' },
  { cn:'中景',   en:'medium shot' },
  { cn:'近景',   en:'medium close-up' },
  { cn:'特写',   en:'close-up' },
];

// 画质后缀：所有提示词最后都加，相当于"滤镜保底"
export const QUALITY_EN = 'masterpiece, best quality, ultra detailed, cinematic lighting, film grain, 35mm lens';
export const NEGATIVE_EN = 'no watermark, no text, no deformed hands, no extra limbs, no blur, low quality';

// 示例素材
export const DEMOS = {
  rain: '雨夜，林晚撑着黑伞站在旧巷口。远处霓虹在水洼里碎成一片。她低头看了三次手机，屏幕亮了又灭。等的人迟迟没来，雨水顺着伞骨滴落成线。她终于转身走进黑暗的巷子深处。',
  battle: '黄沙漫天，两军对垒。将军勒马立于阵前，铁甲映着残阳。他缓缓拔出长剑，剑锋指向敌阵。身后三万将士屏息无声。风卷起旌旗，战鼓终于擂响。',
  scifi: '星舰穿过虫洞的瞬间，舷窗外星光被拉成细长的线。舰长握紧扶手，仪表盘红光闪烁。警报声在舱内回荡，导航系统发出刺耳的提示。她深吸一口气，下达了跃迁指令。'
};
