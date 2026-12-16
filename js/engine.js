// ============================================================
// engine.js —— 算法层（纯逻辑，不碰页面）
// ------------------------------------------------------------
// 第 5 课升级：每个工位现在都是「AI 优先 + 本地规则兜底」。
//   - 配了 API Key  → 走大模型，卡片上显示 ✨ AI 生成
//   - 没配 / 调用失败 / 返回乱码 → 自动切回本地规则，显示 ⚙️ 本地规则
// 这样保证作品在任何环境下都不会白屏。
// ============================================================
import { SHOT_SIZES, QUALITY_EN, NEGATIVE_EN } from './lexicon.js';
import { aiStep } from './llm.js';
import { rulesForDim, taughtStyleHits } from './rules.js';
import { reScoreRules, reTagToEn } from './ruleEngine.js';
import { pSplit, pStyle, pWorld, pCharacter, pScript, pStoryboard, pImage, pVideo } from './prompts.js';

// $ 是"按 id 抓元素"的简写（名字习惯源自 jQuery）
export const $ = id => document.getElementById(id);

export const sleep = ms => new Promise(r => setTimeout(r, ms));     // 暂停函数

// HTML 转义：把 < > 等符号变成安全字符，防止用户输入破坏页面结构（安全意识）
export const esc = s => String(s).replace(/[&<>"]/g,
  c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));

/* ============================================================
   2. 核心算法：文本分析（本地规则部分，永远可用）
   ============================================================ */

// 切句子：按中文标点切分
export function splitSentences(text) {
  return text
    .split(/[。！？!?；;\n]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 2);
}

// 从规则集命中关键词（P0 已升级为打分引擎：reScoreRules，见 ruleEngine.js）
// 旧的字面 includes 版 matchLex 已删除 —— 它会把「上海」误判成海、让高频词平权

// 提取人物：找出"XX说/XX转身"这种「名字+动作」结构
export function extractCharacters(text) {
  const names = [];
  const re = /([一-龥]{2,3})(?=说|道|问道|答道|低声|喊道|笑了|转身|抬手|握紧|勒马|拔出|深吸|低头|站起)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (!names.includes(m[1])) names.push(m[1]);
  }
  // 一个都没抓到 → 用代词兜底，保证流水线不中断
  if (!names.length) {
    if (/她/.test(text)) names.push('她（女主）');
    else if (/他/.test(text)) names.push('他（男主）');
    else names.push('主角');
  }
  return names.slice(0, 4);
}

// 提取台词：抓引号里的内容
export function extractLines(text) {
  const re = /[""「」『』]([^""「」『』]{1,60})[""「」『』]/g;
  const out = []; let m;
  while ((m = re.exec(text)) !== null) out.push(m[1]);
  return out;
}

// 决定第 i 个镜头用什么景别：开场远景建立 → 中间中近景 → 结尾拉远收束
export function pickShotSize(i, total) {
  if (i === 0) return SHOT_SIZES[0];              // 大远景：建立环境
  if (i === total - 1 && total > 2) return SHOT_SIZES[1]; // 远景：收尾
  const mid = [SHOT_SIZES[3], SHOT_SIZES[4], SHOT_SIZES[5], SHOT_SIZES[2]];
  return mid[(i - 1) % mid.length];
}

// 决定运镜：按句子里动作规则的得分取最高（教过的词权重更高；「看」这类泛词权重最低）
export function pickCamera(sentence, i) {
  const hits = reScoreRules(sentence, 'action', rulesForDim('action'));
  if (hits.length) return { key: hits[0].words[0], en: hits[0].out };
  const dft = [
    { key:'推进', en:'slow push in' },
    { key:'固定', en:'static locked shot' },
    { key:'横摇', en:'slow pan left to right' },
    { key:'跟拍', en:'smooth follow shot' },
  ];
  return dft[i % dft.length];
}

// 把单个中文关键词翻译成英文画面描述（打分引擎版：具体词优先、教过的词优先；找不到返回空串）
export function lexToEn(key, dim) {
  return reTagToEn(key, dim, rulesForDim(dim));
}

// 小徽章：标出这一步是 AI 算的还是本地规则算的
// 小徽章：标出这一步是 AI 算的还是本地规则算的；
// 如果是降级，必须把原因一起显示出来 —— 失败不能悄悄过去
export const srcBadge = (src, reason) =>
  (src === 'ai'
    ? '<span class="tag tag-ai">✨ AI 生成</span>'
    : '<span class="tag">⚙️ 本地规则</span>')
  + (reason ? `<span class="tag tag-warn">⚠ ${esc(reason)}</span>` : '');

// 按模板的节奏偏好微调镜头时长：预告片偏快(-1)，纪录片偏慢(+1)
export function biasDur(dur, tpl) {
  const bias = (tpl && tpl.durBias) || 0;
  return Math.min(8, Math.max(1, dur + bias));
}

/* ============================================================
   3. 六个工位函数
   ------------------------------------------------------------
   每个函数的统一套路：
     1. 调 aiStep：先试 AI，失败自动执行 fallback（本地规则）
     2. 用 state 里的数据拼出一张卡片返回
   ============================================================ */

// ① 文本拆解
export async function step1(state) {
  await aiStep({ state, srcKey: 'src1',
    buildPrompt: () => pSplit(state.raw),
    apply: d => {
      // 校验不通过就 return false，aiStep 会自动改走 fallback
      if (!Array.isArray(d.sentences) || !d.sentences.length) return false;
      state.sentences   = d.sentences.slice(0, 8);
      state.sceneTags   = (d.scene   || []).slice(0, 5);
      state.emotionTags = (d.emotion || []).slice(0, 5);
      // 中文关键词 → 词典里的英文画面描述
      state.sceneEn   = state.sceneTags.map(k => lexToEn(k, 'scene')).filter(Boolean);
      state.emotionEn = state.emotionTags.map(k => lexToEn(k, 'emotion')).filter(Boolean);
      if (!state.emotionEn.length) state.emotionEn = ['neutral mood, natural lighting'];
      return true;
    },
    fallback: () => {
      const sents = splitSentences(state.raw);
      // 打分制：按权重×位置排序，场景取前3、情绪取前2（方案第五节：维度内取前N）
      const sceneHits = reScoreRules(state.raw, 'scene', rulesForDim('scene')).slice(0, 3);
      const emoHits = reScoreRules(state.raw, 'emotion', rulesForDim('emotion')).slice(0, 2);
      state.sentences   = sents.slice(0, 8);
      state.sceneTags   = sceneHits.map(h => h.words[0]);
      state.emotionTags = emoHits.map(h => h.words[0]);
      state.sceneEn     = sceneHits.map(h => h.out);
      state.emotionEn   = emoHits.length ? emoHits.map(h => h.out) : ['neutral mood, natural lighting'];
    }
  });

  const tags = [...state.sceneTags, ...state.emotionTags];
  return {
    index: '01',
    title: '文本拆解',
    body: `${srcBadge(state.src1, state.src1Fail)}<br><b>镜头数：</b>${state.sentences.length} 个　<b>场景元素：</b>${state.sceneTags.join('、') || '（未识别，可手动补充）'}<br>
           <b>情绪基调：</b>${state.emotionTags.join('、') || '中性'}`,
    tags: tags.length ? tags : ['无关键词'],
    prompt: state.sentences.map((s, i) => `镜头${i + 1}｜${s}`).join('\n'),
  };
}

// ② 美术基调
export async function step2(state) {
  await aiStep({ state, srcKey: 'src2',
    buildPrompt: () => pStyle(state),
    apply: d => {
      if (!d.styleEn || typeof d.styleEn !== 'string') return false;
      state.styleEn = [d.styleEn.trim(), state.template ? state.template.styleExtra : ''].filter(Boolean).join(', ');
      return true;
    },
    // 本地规则：把画面元素 + 情绪拼成"总风格串"，后面所有提示词都会引用它
    fallback: () => {
      state.styleEn = [
        state.styleBase,
        ...state.sceneEn.slice(0, 3),
        ...state.emotionEn.slice(0, 1),
        ...taughtStyleHits(state.raw),   // 教过的其他类别词（题材/人物/叙事…命中原文时并入整体风格）
        state.template ? state.template.styleExtra : ''
      ].filter(Boolean).join(', ');
    }
  });

  return {
    index: '02',
    title: '美术基调',
    body: `${srcBadge(state.src2, state.src2Fail)}<br><b>风格：</b>${esc(state.styleCN)}<br><b>画幅：</b>16:9 宽银幕　<b>色调：</b>${state.emotionEn[0]}`,
    tags: [state.styleCN, '16:9', '35mm'],
    prompt: `[英文风格串 · 后续所有画面的基础]\n${state.styleEn}\n\n[通用画质后缀]\n${QUALITY_EN}\n\n[负向提示词 Negative Prompt]\n${NEGATIVE_EN}`,
  };
}

// 世界观列表渲染：每条都必须带上"依据"，方便核验来源
const worldList = list => list.map(w =>
  `<div style="margin:5px 0"><b>${esc(w.dim)}：</b>${esc(w.text)}<br>`
  + `<span style="color:#8a8578;font-size:12px">${esc(w.basis)}</span></div>`
).join('');

// ③ 世界观设定
export async function step3(state) {
  await aiStep({
    state, srcKey: 'src3',
    buildPrompt: () => pWorld(state),
    apply: d => {
      if (!Array.isArray(d.world) || !d.world.length) return false;
      state.world = d.world.slice(0, 12).map(w => ({
        dim: w.dim || '设定',
        text: w.text || '',
        basis: w.basis || '（模型未标注依据）'
      }));
      return true;
    },
    // 本地规则：从场景规则反推，并按置信度如实标注依据 —— 没有依据就写"无"
    fallback: () => {
      const hits = reScoreRules(state.raw, 'scene', rulesForDim('scene')).slice(0, 4);
      state.world = hits.length
        ? hits.map(h => ({
            dim: '环境',
            text: h.words.join('、'),
            basis: h.tier === 'strong'
              ? `原文依据：命中场景词「${h.words.join('」「')}」`
              : `推演：弱信号「${h.words[0]}」（画面描述为词典联想）`
          }))
        : [{ dim: '环境', text: '未识别到明确设定', basis: '依据：无（原文未命中任何场景词）' }];
    }
  });

  return {
    index: '03',
    title: '世界观设定',
    body: `${srcBadge(state.src3, state.src3Fail)}<br>${worldList(state.world)}`,
    tags: state.world.map(w => w.dim),
    prompt: state.world.map(w => `【${w.dim}】${w.text}\n依据：${w.basis}`).join('\n\n'),
  };
}

// ④ 角色设定
export async function step4(state) {
  await aiStep({ state, srcKey: 'src4',
    buildPrompt: () => pCharacter(state.raw),
    apply: d => {
      if (!Array.isArray(d.characters) || !d.characters.length) return false;
      state.characters = d.characters.map(c => c.name).slice(0, 4);
      state.charEn = d.characters.map(c => ({
        name: c.name,
        en: `${c.en}, consistent appearance, ${state.styleBase}`
      }));
      return true;
    },
    fallback: () => {
      state.characters = extractCharacters(state.raw);
      state.charEn = state.characters.map((name, i) => ({
        name,
        en: `${name}, ${i === 0 ? 'protagonist, center of frame' : 'supporting character'}, detailed face, expressive eyes, consistent appearance, ${state.styleBase}`
      }));
    }
  });

  return {
    index: '04',
    title: '角色设定',
    body: `${srcBadge(state.src4, state.src4Fail)}<br><b>识别到 ${state.charEn.length} 个角色：</b>${state.charEn.map(c => esc(c.name)).join('、')}<br>
           <span style="color:#8a8578;font-size:12px">提示：真实项目里应补充年龄、服装、性格，角色一致性才稳。</span>`,
    tags: state.characters,
    prompt: state.charEn.map(c => `【${c.name}】character sheet, front view, full body\n${c.en}\n${QUALITY_EN}`).join('\n\n'),
  };
}

// ⑤ 剧本与对白
export async function step5(state) {
  await aiStep({
    state, srcKey: 'src5',
    buildPrompt: () => pScript(state),
    apply: d => {
      if (!Array.isArray(d.scenes) || !d.scenes.length) return false;
      state.scenes = d.scenes.slice(0, 6).map((s, i) => ({
        no: i + 1,
        place: s.place || '不详',
        time: s.time || '不详',
        action: s.action || '',
        dialogue: s.dialogue || '（无对白）'
      }));
      return true;
    },
    // 本地规则：把镜头句子包装成剧本格式，原文没有台词就如实写"（无对白）"
    fallback: () => {
      const lines = extractLines(state.raw);
      state.scenes = (state.sentences || []).slice(0, 6).map((s, i) => ({
        no: i + 1,
        place: '不详',
        time: '不详',
        action: `[${s}]`,
        dialogue: lines[i] ? `${(state.characters || [])[0] || '角色'}：${lines[i]}` : '（无对白）'
      }));
    }
  });

  return {
    index: '05',
    title: '剧本与对白',
    body: `${srcBadge(state.src5, state.src5Fail)}<br>共 <b>${state.scenes.length}</b> 个场景`,
    tags: state.scenes.map(s => `场景${s.no}`),
    prompt: state.scenes.map(s =>
      `场景${s.no}｜${s.place}｜${s.time}\n${s.action}\n${s.dialogue}`
    ).join('\n\n'),
  };
}

// ⑥ 分镜脚本
export async function step6(state) {
  await aiStep({ state, srcKey: 'src6',
    buildPrompt: () => pStoryboard(state.sentences),
    apply: d => {
      if (!Array.isArray(d.shots) || !d.shots.length) return false;
      state.shots = d.shots.slice(0, 8).map((s, i) => ({
        no: i + 1,
        cn: s.cn || state.sentences[i] || '',
        size: s.size || '中景',
        sizeEn: s.sizeEn || 'medium shot',
        cam: s.cam || '推进',
        camEn: s.camEn || 'slow push in',
        dur: biasDur(Number(s.dur) || 4, state.template),   // 按模板节奏偏好微调
        line: s.line || '（无台词，环境声）'
      }));
      return true;
    },
    fallback: () => {
      const lines = extractLines(state.raw);
      state.shots = state.sentences.map((s, i) => {
        const size = pickShotSize(i, state.sentences.length);
        const cam = pickCamera(s, i);
        const dur = biasDur(size.cn === '特写' ? 3 : (size.cn === '大远景' ? 5 : 4), state.template);
        return {
          no: i + 1, cn: s,
          size: size.cn, sizeEn: size.en,
          cam: cam.key, camEn: cam.en,
          dur, line: lines[i] || '（无台词，环境声）'
        };
      });
    }
  });

  return {
    index: '06',
    title: '分镜脚本',
    body: `${srcBadge(state.src6, state.src6Fail)}<br>共 <b>${state.shots.length}</b> 个镜头，总时长约 <b>${state.shots.reduce((a, b) => a + b.dur, 0)}</b> 秒`,
    tags: state.shots.map(s => `${s.no}.${s.size}`),
    prompt: state.shots.map(s =>
      `镜头 ${s.no}｜景别 ${s.size}｜运镜 ${s.cam}｜${s.dur}s\n画面：${s.cn}\n台词：${s.line}`
    ).join('\n\n'),
  };
}

// ⑦ 文生图提示词
export async function step7(state) {
  await aiStep({ state, srcKey: 'src7',
    buildPrompt: () => pImage(state),
    apply: d => {
      if (!Array.isArray(d.prompts) || !d.prompts.length) return false;
      state.imagePrompts = d.prompts.map((p, i) => ({
        no: Number(p.no) || i + 1,
        cn: p.cn || '',
        // 追加模板专属词（如"eye-catching subject"）
        en: [p.en || '', state.template ? state.template.promptExtra : ''].filter(Boolean).join(', ')
      }));
      return true;
    },
    fallback: () => {
      state.imagePrompts = state.shots.map(s => ({
        no: s.no,
        cn: `${s.size}，${s.cam}。${s.cn}`,
        en: `${s.sizeEn}, ${s.camEn}, ${s.cn.replace(/[，。、]/g, ' ').trim()}, ${state.styleEn}, ${state.template ? state.template.promptExtra + ', ' : ''}${QUALITY_EN}, --ar 16:9`
      }));
    }
  });

  return {
    index: '07',
    title: '文生图提示词',
    body: `${srcBadge(state.src7, state.src7Fail)}<br>每个镜头一条，可直接投喂给 Midjourney / Stable Diffusion / 即梦。<br>
           <span style="color:#8a8578;font-size:12px">结构 = 景别 + 运镜 + 主体动作 + 风格 + 画质 + 画幅</span>`,
    tags: state.imagePrompts.map(p => `镜头${p.no}`),
    prompt: state.imagePrompts.map(p => `【镜头 ${p.no}】\n中文：${p.cn}\nEN：${p.en}`).join('\n\n'),
  };
}

// ⑧ 图生视频提示词
export async function step8(state) {
  await aiStep({ state, srcKey: 'src8',
    buildPrompt: () => pVideo(state.shots),
    apply: d => {
      if (!Array.isArray(d.prompts) || !d.prompts.length) return false;
      state.videoPrompts = d.prompts.map((p, i) => ({
        no: Number(p.no) || i + 1,
        cn: p.cn || '',
        en: p.en || ''
      }));
      return true;
    },
    fallback: () => {
      state.videoPrompts = state.shots.map(s => ({
        no: s.no,
        cn: `${s.cam}，主体保持清晰，画面自然运动，${s.dur} 秒`,
        en: `${s.camEn}, subject stays in frame, natural motion, smooth and stable, ${s.dur} seconds, cinematic, ${state.styleBase}`
      }));
    }
  });

  return {
    index: '08',
    title: '图生视频提示词',
    body: `${srcBadge(state.src8, state.src8Fail)}<br>投喂给可灵 / Runway / Pika。<b>关键：视频提示词只写"动什么"，不要重复画面内容</b>，否则画面会乱变形。`,
    tags: state.videoPrompts.map(p => `镜头${p.no}`),
    prompt: state.videoPrompts.map(p => `【镜头 ${p.no}】\n中文：${p.cn}\nEN：${p.en}\nNegative：no flicker, no morphing, no warp, keep consistent`).join('\n\n'),
  };
}
