// ============================================================
// 响应模板库 — 高频场景模板化生成
// 目标: 模拟Token消耗降低40%
// ============================================================

/** 欢迎语模板 */
export const WELCOME_TEMPLATES = {
  default: {
    message: `👋 你好！我是你的**智能导购助手**，可以帮你在海量商品中快速找到最合适的选择。

请告诉我你想做什么？`,
    quickActions: [
      { id: 'gift', label: '🎁 挑礼物', icon: '', scenario: 'gift' as const },
      { id: '3c', label: '💻 比价格', icon: '', scenario: '3c' as const },
    ],
  },
};

/** 追问确认模板 */
export const CLARIFY_TEMPLATES: Record<string, string[]> = {
  budget: [
    '在预算方面，你的心理价位大概是多少呢？',
    '了解了！那预算方面有什么考虑吗？',
  ],
  recipient: [
    '这个礼物是送给谁的呢？不同对象适合的礼物差别很大哦~',
    '送的对象是谁呀？这样我能更精准地推荐~',
  ],
  category: [
    '有没有偏好的品类？比如美妆、数码还是服饰？',
    '心里有大概想买的品类吗？或者我帮你海选一下？',
  ],
  default: [
    '为了给你更精准的推荐，我还想了解一下…',
    '再告诉我一个小小的信息，我就能给你更好的推荐啦~',
  ],
};

/** CoT思考状态文本 (用于前端loading动画) */
export const COT_THINKING_STEPS = [
  { text: '🔍 正在解析你的需求…', duration: 600 },
  { text: '📊 正在海量商品中筛选…', duration: 800 },
  { text: '⚖️ 正在综合对比参数…', duration: 700 },
  { text: '💡 正在生成推荐理由…', duration: 500 },
];

/** 推荐结果介绍模板 */
export const RESULT_INTRO_TEMPLATES: Record<string, string[]> = {
  gift: [
    '🎉 根据你的需求，我为你精心挑选了以下 **{count}** 款礼物：',
    '✨ 综合分析后，以下 **{count}** 款商品最适合你的送礼场景：',
  ],
  '3c': [
    '📊 经过性能、价格、品牌多维度对比，为你推荐Top **{count}**：',
    '💻 综合性价比分析结果如下，Top **{count}** 推荐：',
  ],
};

/**
 * 精确查询无结果时的如实告知模板。
 *
 * 不降级到同类商品或热销榜: 用户点名要"口红"却收到一张面膜，
 * 比直接说"没有"更让人困惑。{term} 是用户原话里的商品词。
 */
export const NOT_FOUND_TEMPLATES = [
  '抱歉，我的商品库里暂时没有「**{term}**」的真实商品。\n\n我不想拿别的同类商品来凑数，所以这次不给你推荐了。换个商品词试试，或者问我别的？',
  '我按商品名找了一圈，没有找到「**{term}**」。\n\n与其推一堆不相干的东西，不如直接告诉你：这个我暂时没有货。要看看别的商品吗？',
];

/** 兜底推荐介绍模板 */
export const FALLBACK_INTRO_TEMPLATES = [
  '😅 抱歉，根据你提供的信息我还不太确定什么最适合你。\n\n不过别担心！以下是当前**最热门**的商品，大家都在买 👇\n\n你也可以点击下方按钮**转人工客服**获得更精准的帮助。',
  '🤔 你的需求有点特别呢，我的推荐置信度不太够。\n\n先看看**热销爆款**吧，或者让我们的**人工导购**为你服务 👇',
];

/** Token预估常量 */
export const TOKEN_ESTIMATES = {
  // 每个场景的模板化生成Token预估
  templateMode: {
    intentRecognition: 150,
    cotReasoning: 400,
    reasonGeneration: 200,
    total: 750,
  },
  // 全动态生成的Token预估 (如果没有模板化)
  fullDynamicMode: {
    intentRecognition: 350,
    cotReasoning: 800,
    reasonGeneration: 450,
    total: 1600,
  },
};

/**
 * 填充模板变量
 */
export function fillTemplate(
  template: string,
  variables: Record<string, string | number>
): string {
  let result = template;
  for (const [key, value] of Object.entries(variables)) {
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value));
  }
  return result;
}

/**
 * 获取随机模板
 */
export function getRandomTemplate(templates: string[]): string {
  return templates[Math.floor(Math.random() * templates.length)];
}
