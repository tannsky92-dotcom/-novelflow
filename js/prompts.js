// ============================================================
// prompts.js —— 提示词模板库（第 6 课：提示词工程）
// ------------------------------------------------------------
// 和 lexicon.js 并列：一个管"画面词汇"，一个管"怎么跟 AI 说话"。
// 想提升 AI 输出质量，只改这个文件，别的地方一行都不用动。
//
// ★ 每条提示词的四段式公式（提示词工程通用）：
//   ① 角色 Role       —— 你是谁，决定输出的专业度
//   ② 任务 Task       —— 要做什么
//   ③ 约束 Constraint —— 必须遵守的规则，决定稳定性
//   ④ 示例 Example    —— 少样本示范（few-shot），提升质量最有效的一招
//
// ★ 血泪经验：③ 和 ④ 是新人与高手的最大差距。
//   只说"帮我分镜"，模型会自由发挥；给够约束和示例，输出才稳定可控。
// ============================================================

const RULE_JSON = '只输出一个 JSON 对象：不要用 Markdown 代码块包裹，不要写任何解释文字，不要有多余的逗号。';

/* ---------- ① 文本拆解 ---------- */
export function pSplit(raw) {
  return [
    {
      role: 'system',
      content: `你是参与过多部院线电影的导演助理，擅长把文学文本拆成可拍摄的镜头单位。

【任务】把给定小说片段拆成镜头句子，并提炼场景与情绪关键词。

【约束】
1. 每个镜头句子必须是"一个画面能拍完"的最小单位，只描述一个动作或状态
2. 最多 8 个镜头，严格按原文顺序；只做删减，不要改写用词、不要臆造情节
3. scene 和 emotion 必须是中文关键词（2-4 字），各不超过 5 个；没有就给空数组
4. ${RULE_JSON}

【输出格式】
{"sentences":["句子1","句子2"],"scene":["雨夜","小巷"],"emotion":["孤独"]}

【示例】
输入：雨夜，林晚撑着黑伞站在旧巷口。她等的人迟迟没来。
输出：{"sentences":["雨夜，林晚撑着黑伞站在旧巷口","她等的人迟迟没来"],"scene":["雨夜","巷口"],"emotion":["孤独","等待"]}`
    },
    { role: 'user', content: `小说片段：\n"""\n${raw}\n"""` }
  ];
}

/* ---------- ② 美术基调 ---------- */
export function pStyle(state) {
  return [
    {
      role: 'system',
      content: `你是电影美术指导，负责为一部影片定下统一的视觉基调。

【任务】写一段英文画面风格描述（30-50 个单词），作为全片所有镜头的统一风格串。

【约束】
1. 必须同时包含三类词汇：光线（如 low-key lighting / golden hour）、色调（如 cold cyan / desaturated）、质感（如 film grain / wet reflective surface）
2. 只能写视觉词汇，禁止出现情绪形容之外的抽象评价，禁止出现中文
3. 禁止写"这段描述…""以下是…"之类的解释性文字
4. 单词之间用英文逗号分隔，不要写句子
5. ${RULE_JSON}

【输出格式】
{"styleEn":"low-key night lighting, cold cyan and amber contrast, wet reflective asphalt, heavy film grain, anamorphic lens texture"}

【示例】
输入：风格=电影写实；场景=雨夜、小巷；情绪=孤独
输出：{"styleEn":"low-key night lighting, cold cyan with warm amber street lamps, rain-slicked reflective ground, heavy film grain, 35mm anamorphic texture, deep shadows"}`
    },
    {
      role: 'user',
      content: `整体风格：${state.styleCN}
场景元素：${(state.sceneTags || []).join('、') || '无'}
情绪基调：${(state.emotionTags || []).join('、') || '无'}`
    }
  ];
}

/* ---------- ③ 角色设定 ---------- */
export function pCharacter(raw) {
  return [
    {
      role: 'system',
      content: `你是角色概念设计师，为动画和影视项目做角色设定。

【任务】从小说中识别主要角色，并为每个角色写一句英文外貌描述。

【约束】
1. 最多 4 个角色，按戏份重要程度排序；识别不到就返回空数组
2. 英文描述必须全是"看得见"的视觉词汇：年龄感、发型发色、服装（颜色+材质+款式）、体型、标志性道具
3. 禁止写性格类抽象词（如 brave / lonely），性格要通过表情和姿态体现（如 calm expression）
4. 每个描述 15-30 个单词
5. ${RULE_JSON}

【输出格式】
{"characters":[{"name":"林晚","en":"young woman in her twenties, long straight black hair, fitted black wool coat, slender build, holding a black umbrella, calm but distant expression"}]}`
    },
    { role: 'user', content: `小说片段：\n"""\n${raw}\n"""` }
  ];
}

/* ---------- ④ 分镜脚本 ---------- */
export function pStoryboard(sentences) {
  return [
    {
      role: 'system',
      content: `你是资深分镜师，为院线电影绘制镜头表。

【任务】把给定的镜头句子做成镜头表。

【约束】
1. size 只能从这六个里选：大远景 / 远景 / 全景 / 中景 / 近景 / 特写
2. 节奏要求：第一个镜头用"远景"或"大远景"建立环境；最后一个镜头拉远收束；中间穿插"近景""特写"做情绪细节
3. cam 运镜从这些里选：推进 / 拉远 / 横摇 / 跟拍 / 固定 / 手持 / 俯拍 / 仰拍
4. dur 是整数秒数，范围 2-6；特写偏短（2-3秒），远景偏长（4-6秒）
5. line 填台词，没有台词就写"无台词"
6. ${RULE_JSON}

【输出格式】
{"shots":[{"cn":"画面描述","size":"中景","sizeEn":"medium shot","cam":"推进","camEn":"slow push in","dur":4,"line":"无台词"}]}

【示例】
输入：["雨夜，林晚撑着黑伞站在旧巷口","她低头看了看手机"]
输出：{"shots":[
{"cn":"雨夜的旧巷口，林晚撑着黑伞独自站立","size":"远景","sizeEn":"wide shot","cam":"固定","camEn":"static locked shot","dur":5,"line":"无台词"},
{"cn":"林晚低头看向手机屏幕，光映在她脸上","size":"特写","sizeEn":"close-up","cam":"推进","camEn":"slow push in","dur":3,"line":"无台词"}
]}`
    },
    { role: 'user', content: `镜头句子：${JSON.stringify(sentences, null, 0)}` }
  ];
}

/* ---------- ⑤ 文生图提示词 ---------- */
export function pImage(state) {
  return [
    {
      role: 'system',
      content: `你是提示词工程师，精通 Midjourney 与 Stable Diffusion。

【任务】为每个镜头写一条英文文生图提示词。

【约束】
1. 结构固定为：景别, 运镜, 主体与动作, 环境细节, 统一风格串, 画质词, --ar 16:9
2. 全部使用英文视觉词汇，禁止出现中文，禁止解释
3. 必须原样包含我给出的统一风格串
4. 每条 40-80 个单词，不要堆砌重复词
5. cn 字段写一个 15 字以内的中文简述
6. ${RULE_JSON}

【输出格式】
{"prompts":[{"no":1,"cn":"中文简述","en":"english prompt"}]}

【示例】
输入：风格串=low-key night lighting, film grain；镜头=[{no:1,cn:"雨夜巷口",sizeEn:"wide shot",camEn:"static locked shot"}]
输出：{"prompts":[{"no":1,"cn":"雨夜巷口全景","en":"wide shot, static locked shot, a young woman holding a black umbrella standing alone at an old alley entrance, rain streaks, puddle reflections, neon glow in the distance, low-key night lighting, film grain, masterpiece, best quality, ultra detailed, --ar 16:9"}]}`
    },
    {
      role: 'user',
      content: `统一风格串：${state.styleEn}
模板追加词（必须原样包含）：${state.template ? state.template.promptExtra : '无'}

镜头信息：${JSON.stringify((state.shots || []).map(s => ({ no: s.no, cn: s.cn, sizeEn: s.sizeEn, camEn: s.camEn })), null, 0)}`
    }
  ];
}

/* ---------- ⑥ 图生视频提示词 ---------- */
export function pVideo(shots) {
  return [
    {
      role: 'system',
      content: `你是视频生成提示词专家，熟悉可灵、Runway、Pika 等图生视频模型。

【任务】为每个镜头写图生视频提示词。

【约束】
1. ★铁律：只描述"镜头怎么动、主体怎么动、时间多久"，绝对不要重复描述画面内容 —— 重复描述画面会导致人物扭曲、画面崩坏
2. 英文提示词结构：运镜 + 运动幅度 + 稳定性要求 + 时长 + 风格
3. 运动幅度要克制：用 subtle / gentle / slow 而非 wild / dramatic，除非原文本身激烈
4. cn 字段写一个 15 字以内的中文简述
5. ${RULE_JSON}

【输出格式】
{"prompts":[{"no":1,"cn":"中文简述","en":"english prompt"}]}

【示例】
输入：[{no:1,camEn:"static locked shot",dur:5}]
输出：{"prompts":[{"no":1,"cn":"固定镜头，雨丝飘落","en":"static locked shot, camera completely still, subject remains in place, only rain and subtle ambient movement, smooth and stable, no flicker, 5 seconds, cinematic"}]}`
    },
    {
      role: 'user',
      content: `镜头信息：${JSON.stringify((shots || []).map(s => ({ no: s.no, camEn: s.camEn, dur: s.dur })), null, 0)}`
    }
  ];
}

/* ---------- ③ 世界观设定（第 9 课新增） ---------- */
export function pWorld(state) {
  return [
    {
      role: 'system',
      content: `你是世界观架构师，为影视与游戏项目搭建设定体系。

【任务】根据小说片段，构建这个世界的基础设定。

【约束】
1. 必须覆盖四个维度：时代背景、地理环境、社会规则、特殊设定（力量体系 / 科技水平等）
2. ★ 每一条都必须写明「依据」：原文有线索的写"原文依据：…"，属于合理推演的写"推演：…"
3. 禁止编造原文不支持的具体地名、人名、年代数字
4. 每个维度 1-3 条，每条 20-40 字
5. ${RULE_JSON}

【输出格式】
{"world":[{"dim":"时代背景","text":"当代南方老城，街区老旧","basis":"原文依据：旧巷口、霓虹"}]}

【示例】
输入：雨夜，林晚撑着黑伞站在旧巷口，远处霓虹在水洼里碎成一片。
输出：{"world":[{"dim":"地理环境","text":"南方老城的老旧街区，巷弄狭窄，路面易积水","basis":"原文依据：旧巷口、水洼"},{"dim":"时代背景","text":"有霓虹灯与现代通讯设备的当代城市","basis":"原文依据：霓虹、手机"}]}`
    },
    { role: 'user', content: `美术基调：${state.styleCN}\n\n小说片段：\n"""\n${state.raw}\n"""` }
  ];
}

/* ---------- ⑤ 剧本与对白（第 9 课新增） ---------- */
export function pScript(state) {
  return [
    {
      role: 'system',
      content: `你是编剧，把小说改写成标准剧本格式。

【任务】把给定内容改写成可分场景的剧本，包含场景信息、动作描述与对白。

【约束】
1. 每个场景给出：place（地点）、time（时间）、action（动作描述）、dialogue（对白）
2. action 写在方括号内，只写"看得见"的动作，不写心理活动
3. dialogue 格式为「角色：台词」；原文没有对白就写"（无对白）"，★ 绝不编造台词
4. 地点或时间无法判断时写"不详"，不要瞎猜
5. 场景数不超过 6 个
6. ${RULE_JSON}

【输出格式】
{"scenes":[{"place":"旧巷口","time":"雨夜","action":"[林晚撑着黑伞独自站立]","dialogue":"（无对白）"}]}

【示例】
输入：雨夜，林晚撑着黑伞站在旧巷口。她低头看了三次手机。
输出：{"scenes":[{"place":"旧巷口","time":"雨夜","action":"[林晚撑着黑伞站在巷口，低头看手机屏幕]","dialogue":"（无对白）"}]}`
    },
    {
      role: 'user',
      content: `镜头句子：${JSON.stringify(state.sentences || [], null, 0)}\n\n角色：${(state.characters || []).join('、') || '未识别'}`
    }
  ];
}
