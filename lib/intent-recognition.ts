import { UserIntent, IntentResult, Scenario, BudgetRange, ClarificationQA } from './types';
import { deepseekJson, LlmUsageAccumulator } from './deepseek';
import { findProductTerm } from './product-terms';

// ============================================================
// 意图识别与主动追问模块
// 输入: 用户文本 → 输出: 结构化需求 + 追问策略
// ============================================================

/** 预设追问树 — 送礼场景 */
const GIFT_QUESTION_TREE = [
  {
    field: 'budget',
    question: '你的预算大概是多少呢？',
    options: ['500以下', '500-2000', '2000-5000', '5000以上'],
    weight: 30, // 该字段对置信度的贡献权重
  },
  {
    field: 'recipient',
    question: '这是送给谁的呀？',
    options: ['女友', '男友', '父母/长辈', '同事/朋友'],
    weight: 30,
  },
  {
    field: 'category',
    question: '有什么品类偏好吗？比如美妆、数码还是服饰？',
    options: ['美妆护肤', '数码产品', '服饰包包', '食品礼盒', '随便看看'],
    weight: 25,
  },
];

/** 预设追问树 — 3C比价场景 */
const COMPARE_QUESTION_TREE = [
  {
    field: 'budget',
    question: '你的预算范围是多少？',
    options: ['3000以下', '3000-5000', '5000-7000', '7000-10000', '10000以上'],
    weight: 35,
  },
  {
    field: 'category',
    question: '主要想买哪种类型的数码产品？',
    options: ['游戏本', '轻薄办公本', '手机', '平板/配件'],
    weight: 35,
  },
  {
    field: 'usage',
    question: '主要用途是什么？',
    options: ['打游戏', '日常办公', '视频剪辑', '编程开发', '追剧学习'],
    weight: 20,
  },
];

/** 场景关键词库 */
const SCENARIO_KEYWORDS: Record<string, { scenario: Scenario; weight: number }> = {
  // 送礼场景
  '送礼': { scenario: 'gift', weight: 30 },
  '礼物': { scenario: 'gift', weight: 30 },
  '挑礼物': { scenario: 'gift', weight: 35 },
  '送给': { scenario: 'gift', weight: 30 },
  '送': { scenario: 'gift', weight: 20 },
  '生日': { scenario: 'gift', weight: 25 },
  '情人节': { scenario: 'gift', weight: 25 },
  '纪念日': { scenario: 'gift', weight: 20 },
  '女朋友': { scenario: 'gift', weight: 20 },
  '男友': { scenario: 'gift', weight: 20 },
  '长辈': { scenario: 'gift', weight: 20 },
  '父母': { scenario: 'gift', weight: 20 },
  '妈妈': { scenario: 'gift', weight: 20 },
  '爸爸': { scenario: 'gift', weight: 20 },
  '朋友': { scenario: 'gift', weight: 15 },
  '闺蜜': { scenario: 'gift', weight: 15 },
  // 3C比价场景
  '笔记本': { scenario: '3c', weight: 30 },
  '电脑': { scenario: '3c', weight: 30 },
  '游戏本': { scenario: '3c', weight: 30 },
  '手机': { scenario: '3c', weight: 25 },
  '性价比': { scenario: '3c', weight: 20 },
  '比价': { scenario: '3c', weight: 20 },
  '比价格': { scenario: '3c', weight: 35 },
  '推荐': { scenario: '3c', weight: 10 },
  '配置': { scenario: '3c', weight: 15 },
  '热门推荐': { scenario: 'gift', weight: 30 },
  '热门': { scenario: 'gift', weight: 20 },
  '预算': { scenario: '3c', weight: 10 },
  '元': { scenario: '3c', weight: 10 },
  '平板': { scenario: '3c', weight: 20 },
  '耳机': { scenario: '3c', weight: 20 },
  '相机': { scenario: '3c', weight: 20 },
};

/** 赠对象关键词识别 */
const RECIPIENT_KEYWORDS: Record<string, string> = {
  '女朋友': '女友',
  '女友': '女友',
  '老婆': '女友',
  '对象': '女友',
  '男朋友': '男友',
  '男友': '男友',
  '老公': '男友',
  '父母': '父母/长辈',
  '爸爸': '父母/长辈',
  '妈妈': '父母/长辈',
  '长辈': '父母/长辈',
  '老人': '父母/长辈',
  '同事': '同事/朋友',
  '朋友': '同事/朋友',
  '闺蜜': '同事/朋友',
  '兄弟': '同事/朋友',
  '同学': '同事/朋友',
};

/** 品类关键词识别 */
const CATEGORY_KEYWORDS: Record<string, string> = {
  '美妆': '美妆护肤',
  '护肤品': '美妆护肤',
  '口红': '美妆护肤',
  '香水': '美妆护肤',
  '化妆品': '美妆护肤',
  '数码': '数码产品',
  '耳机': '数码产品',
  '电子': '数码产品',
  '服饰': '服饰包包',
  '衣服': '服饰包包',
  '包包': '服饰包包',
  '包': '服饰包包',
  '围巾': '服饰包包',
  '鞋': '服饰包包',
  '食品': '食品礼盒',
  '零食': '食品礼盒',
  '巧克力': '食品礼盒',
  '坚果': '食品礼盒',
  '游戏本': '游戏本',
  '笔记本': '笔记本',
  '轻薄本': '轻薄办公本',
  '办公本': '轻薄办公本',
  '手机': '手机',
};

/** 从文本中提取预算信息 */
function extractBudget(input: string): BudgetRange | undefined {
  const budgetPatterns: { pattern: RegExp; range: BudgetRange }[] = [
    { pattern: /(\d+)\s*元?\s*(以|以下|以内)/, range: { min: 0, max: 0, label: '' } },
    { pattern: /(\d+)\s*[-~到至]\s*(\d+)\s*[元块]?/, range: { min: 0, max: 0, label: '' } },
    { pattern: /(\d+)[元块]/, range: { min: 0, max: 0, label: '' } },
  ];

  // 匹配范围: "5000-7000元"
  const rangeMatch = input.match(/(\d+)\s*[-~到至]\s*(\d+)\s*[元块]?/);
  if (rangeMatch) {
    const min = parseInt(rangeMatch[1]);
    const max = parseInt(rangeMatch[2]);
    return { min, max, label: `${min}-${max}元` };
  }

  // 匹配上限: "7000以内", "不超过7000"
  const maxMatch = input.match(/(\d+)\s*[元块]?\s*(以|以下|以内|不超过)/);
  if (maxMatch) {
    const max = parseInt(maxMatch[1]);
    return { min: 0, max, label: `${max}元以内` };
  }

  // 匹配下限: "5000以上"
  const minMatch = input.match(/(\d+)\s*[元块]?\s*(以上|起步|及以上)/);
  if (minMatch) {
    const min = parseInt(minMatch[1]);
    return { min, max: 99999, label: `${min}元以上` };
  }

  // 模糊匹配: "5000左右的笔记本"
  const fuzzyMatch = input.match(/(\d+)\s*[元块]?\s*(左右|大概|差不多)/);
  if (fuzzyMatch) {
    const mid = parseInt(fuzzyMatch[1]);
    return { min: Math.floor(mid * 0.7), max: Math.floor(mid * 1.3), label: `${mid}元左右` };
  }

  // 简单金额: "7000元"
  const simpleMatch = input.match(/(\d+)\s*[元块]/);
  if (simpleMatch) {
    const val = parseInt(simpleMatch[1]);
    return { min: Math.floor(val * 0.8), max: Math.floor(val * 1.2), label: `${val}元左右` };
  }

  return undefined;
}

/** 主入口: 识别用户意图 */
export function recognizeIntent(
  input: string,
  existingIntent?: UserIntent
): IntentResult {
  const reasoningLog: string[] = [];
  reasoningLog.push(`[意图识别] 原始输入: "${input}"`);

  // 如果已有意图(追问回复), 则更新意图
  if (existingIntent) {
    return updateIntentWithAnswer(existingIntent, input, reasoningLog);
  }

  // ——— 第一步: 场景识别 ———
  let scenario: Scenario = 'unknown';
  let scenarioScore = 0;

  for (const [keyword, info] of Object.entries(SCENARIO_KEYWORDS)) {
    if (input.includes(keyword)) {
      scenarioScore += info.weight;
      if (info.weight >= 20) {
        scenario = info.scenario;
      }
    }
  }

  reasoningLog.push(`[场景识别] 匹配场景: ${scenario}, 得分: ${scenarioScore}`);

  // 场景识别失败就降级 —— 但**用户点名了具体商品时不算失败**。
  // "推荐一支口红"里没有场景词(口红不是"挑礼物/比价格"这类词)，
  // 场景分必然是 0，按老逻辑直接降级推热销榜 —— 用户说清楚了要什么，
  // 却收到一堆不相干的爆款。这里放行，让后面按商品词走精确查询。
  const productTerm = findProductTerm(input);
  const namedProduct = Boolean(productTerm);
  if (namedProduct && (scenario === 'unknown' || scenarioScore < 15)) {
    reasoningLog.push(`[场景识别] 场景未知，但识别到具体商品"${productTerm}" → 不降级，按商品词查询`);
  }

  if (!namedProduct && (scenario === 'unknown' || scenarioScore < 15)) {
    reasoningLog.push('[场景识别] 置信度过低, 触发降级');
    return {
      intent: createEmptyIntent(input, 'unknown'),
      nextAction: 'fallback',
      followUpQuestion: '抱歉，我没有完全理解你的需求。你可以试试点击下方的快捷按钮，告诉我你想"挑礼物"还是"比价格"？',
      followUpOptions: ['🎁 挑礼物', '💻 比价格'],
      reasoningLog,
    };
  }

  // ——— 第二步: 提取关键字段 ———
  const budget = extractBudget(input);
  let recipient: string | undefined;
  let category: string | undefined;

  for (const [keyword, value] of Object.entries(RECIPIENT_KEYWORDS)) {
    if (input.includes(keyword)) { recipient = value; break; }
  }

  for (const [keyword, value] of Object.entries(CATEGORY_KEYWORDS)) {
    if (input.includes(keyword)) { category = value; break; }
  }

  // 提取关键词标签
  const keywords = extractKeywords(input);

  // ——— 第三步: 计算置信度 ———
  // 基础分根据场景信号强度动态调整：强信号(≥30)至少55分→进入clarify，弱信号最低30→进入fallback
  const baseConfidence = scenarioScore >= 30 ? 55 : 30;
  let confidence = baseConfidence;
  const missingFields: string[] = [];

  if (budget) {
    confidence += 25;
    reasoningLog.push(`[字段提取] 预算: ${budget.label}`);
  } else {
    missingFields.push('budget');
  }

  if (recipient || scenario === '3c') {
    if (recipient) {
      confidence += 20;
      reasoningLog.push(`[字段提取] 赠送对象: ${recipient}`);
    }
    if (scenario === '3c') confidence += 15; // 3C场景不需要recipient
  } else {
    missingFields.push('recipient');
  }

  if (category) {
    confidence += 20;
    reasoningLog.push(`[字段提取] 品类偏好: ${category}`);
  } else {
    missingFields.push('category');
  }

  // 关键词额外加分
  if (keywords.length >= 3) confidence += 10;
  if (keywords.length >= 5) confidence += 5;

  // cap at 100
  confidence = Math.min(100, confidence);

  reasoningLog.push(`[置信度] 当前置信度: ${confidence}%`);
  reasoningLog.push(`[缺失字段] ${missingFields.join(', ') || '无'}`);

  // 用户点名了具体商品 (口红/吹风机/游戏机) 就直接进 CoT ——
  // 商品词不属于场景词，场景会被判成 unknown 导致置信度不够而降级推热销榜，
  // 但"我要一支口红"其实是最明确的意图，没有比它更该直接推荐的。
  // 规则路径没有 LLM 帮忙，只能靠词表扫。
  const term = findProductTerm(input, keywords);

  // ——— 第四步: 决策下一步 ———
  const intent: UserIntent = {
    scenario,
    budget,
    recipient,
    category,
    productTerm: term,
    keywords,
    confidence,
    missingFields,
    rawInput: input,
    clarificationHistory: [],
  };

  if (term) {
    reasoningLog.push(`[决策] 识别到具体商品"${term}" → 直接进入CoT精确查询`);
    return { intent, nextAction: 'cot', reasoningLog };
  }

  if (confidence >= 80) {
    reasoningLog.push('[决策] 高置信度 → 直接进入CoT推荐');
    return { intent, nextAction: 'cot', reasoningLog };
  }

  if (confidence >= 50) {
    const question = getNextQuestion(intent, scenario);
    reasoningLog.push(`[决策] 中置信度 → 触发追问: "${question?.question}"`);
    return {
      intent,
      nextAction: 'clarify',
      followUpQuestion: question?.question,
      followUpOptions: question?.options,
      reasoningLog,
    };
  }

  reasoningLog.push('[决策] 低置信度 → 降级为热门推荐');
  return {
    intent,
    nextAction: 'fallback',
    followUpQuestion: '抱歉我还不太确定你的需求。要不先看看大家都在买什么？',
    followUpOptions: ['🔥 热门推荐', '🎁 挑礼物', '💻 比价格'],
    reasoningLog,
  };
}

/** 用用户回答更新意图 */
function updateIntentWithAnswer(
  existingIntent: UserIntent,
  answer: string,
  reasoningLog: string[]
): IntentResult {
  reasoningLog.push(`[追问回复] 用户回答: "${answer}"`);

  const intent = { ...existingIntent, rawInput: answer };
  const lastMissing = intent.missingFields;

  // 根据缺失字段的顺序匹配答案
  if (lastMissing.length > 0) {
    const fieldToFill = lastMissing[0];

    switch (fieldToFill) {
      case 'budget':
        const budget = extractBudget(answer);
        if (budget) {
          intent.budget = budget;
          reasoningLog.push(`[字段填充] 预算 → ${budget.label}`);
        } else {
          // 尝试匹配选项
          const budgetOption = matchBudgetOption(answer);
          if (budgetOption) {
            intent.budget = budgetOption;
            reasoningLog.push(`[字段填充] 预算(选项匹配) → ${budgetOption.label}`);
          }
        }
        break;

      case 'recipient':
        for (const [keyword, value] of Object.entries(RECIPIENT_KEYWORDS)) {
          if (answer.includes(keyword)) {
            intent.recipient = value;
            reasoningLog.push(`[字段填充] 赠送对象 → ${value}`);
            break;
          }
        }
        // 如果没有直接匹配, 尝试模糊匹配
        if (!intent.recipient) {
          const fuzzyRecipient = matchRecipientOption(answer);
          if (fuzzyRecipient) {
            intent.recipient = fuzzyRecipient;
            reasoningLog.push(`[字段填充] 赠送对象(模糊) → ${fuzzyRecipient}`);
          }
        }
        break;

      case 'category':
        for (const [keyword, value] of Object.entries(CATEGORY_KEYWORDS)) {
          if (answer.includes(keyword)) {
            intent.category = value;
            reasoningLog.push(`[字段填充] 品类 → ${value}`);
            break;
          }
        }
        if (!intent.category) {
          const fuzzyCat = matchCategoryOption(answer);
          if (fuzzyCat) {
            intent.category = fuzzyCat;
            reasoningLog.push(`[字段填充] 品类(模糊) → ${fuzzyCat}`);
          }
        }
        break;

      case 'usage':
        intent.keywords.push(answer);
        reasoningLog.push(`[字段填充] 用途 → ${answer}`);
        break;
    }

    // 记录问答历史
    intent.clarificationHistory.push({
      question: '',
      answer,
      field: fieldToFill,
    });
  }

  // 更新缺失字段列表
  intent.missingFields = intent.missingFields.filter((f) => {
    switch (f) {
      case 'budget': return !intent.budget;
      case 'recipient': return !intent.recipient && intent.scenario === 'gift';
      case 'category': return !intent.category;
      case 'usage': return false; // usage通过keywords记录
      default: return true;
    }
  });

  // 重新计算置信度
  let confidence = 40; // 已有场景的基础分
  if (intent.budget) confidence += 30;
  if (intent.recipient || intent.scenario === '3c') confidence += intent.scenario === '3c' ? 15 : 25;
  if (intent.category) confidence += 25;
  if (intent.keywords.length >= 3) confidence += 5;
  confidence = Math.min(100, confidence);
  intent.confidence = confidence;

  reasoningLog.push(`[置信度更新] 当前: ${confidence}%`);
  reasoningLog.push(`[剩余缺失] ${intent.missingFields.join(', ') || '无'}`);

  // 决策
  if (confidence >= 80 || intent.clarificationHistory.length >= 2) {
    reasoningLog.push('[决策] 置信度达标或已达最大追问轮数 → 进入CoT');
    return { intent, nextAction: 'cot', reasoningLog };
  }

  if (intent.missingFields.length > 0) {
    const question = getNextQuestion(intent, intent.scenario);
    reasoningLog.push(`[决策] 继续追问: "${question?.question}"`);
    return {
      intent,
      nextAction: 'clarify',
      followUpQuestion: question?.question,
      followUpOptions: question?.options,
      reasoningLog,
    };
  }

  reasoningLog.push('[决策] 信息完备 → 进入CoT');
  return { intent, nextAction: 'cot', reasoningLog };
}

/** 获取下一个追问问题 */
function getNextQuestion(
  intent: UserIntent,
  scenario: Scenario
): { question: string; options: string[] } | null {
  const tree = scenario === 'gift' ? GIFT_QUESTION_TREE : COMPARE_QUESTION_TREE;

  for (const node of tree) {
    if (intent.missingFields.includes(node.field)) {
      return { question: node.question, options: node.options };
    }
  }

  return null;
}

/** 匹配预算选项 */
function matchBudgetOption(answer: string): BudgetRange | undefined {
  if (answer.includes('500以下') || answer.includes('500以内')) return { min: 0, max: 500, label: '500元以下' };
  if (answer.includes('500-2000') || answer.includes('一两千') || answer.includes('1000')) return { min: 500, max: 2000, label: '500-2000元' };
  if (answer.includes('2000-5000') || answer.includes('两三千') || answer.includes('3000')) return { min: 2000, max: 5000, label: '2000-5000元' };
  if (answer.includes('5000以上') || answer.includes('5000+')) return { min: 5000, max: 99999, label: '5000元以上' };
  if (answer.includes('3000以下')) return { min: 0, max: 3000, label: '3000元以下' };
  if (answer.includes('3000-5000')) return { min: 3000, max: 5000, label: '3000-5000元' };
  if (answer.includes('7000-10000') || answer.includes('七八千') || answer.includes('8000')) return { min: 7000, max: 10000, label: '7000-10000元' };
  if (answer.includes('10000以上') || answer.includes('一万')) return { min: 10000, max: 99999, label: '10000元以上' };
  return undefined;
}

/** 匹配赠送对象选项 */
function matchRecipientOption(answer: string): string | undefined {
  if (answer.includes('女') || answer.includes('老婆')) return '女友';
  if (answer.includes('男') || answer.includes('老公')) return '男友';
  if (answer.includes('父母') || answer.includes('爸') || answer.includes('妈') || answer.includes('长辈') || answer.includes('老人')) return '父母/长辈';
  if (answer.includes('同事') || answer.includes('朋友') || answer.includes('闺蜜') || answer.includes('同学')) return '同事/朋友';
  return undefined;
}

/** 匹配品类选项 */
function matchCategoryOption(answer: string): string | undefined {
  if (answer.includes('美妆') || answer.includes('护肤') || answer.includes('化妆') || answer.includes('香水') || answer.includes('口红')) return '美妆护肤';
  if (answer.includes('数码') || answer.includes('电子') || answer.includes('耳机') || answer.includes('音箱')) return '数码产品';
  if (answer.includes('衣服') || answer.includes('服饰') || answer.includes('包') || answer.includes('围巾') || answer.includes('鞋')) return '服饰包包';
  if (answer.includes('食品') || answer.includes('零食') || answer.includes('巧克力') || answer.includes('坚果')) return '食品礼盒';
  if (answer.includes('游戏本') || answer.includes('游戏')) return '游戏本';
  if (answer.includes('轻薄') || answer.includes('办公')) return '轻薄办公本';
  if (answer.includes('手机')) return '手机';
  return undefined;
}

/** 提取关键词 */
function extractKeywords(input: string): string[] {
  const allKeywords = [
    ...Object.keys(SCENARIO_KEYWORDS),
    ...Object.keys(RECIPIENT_KEYWORDS),
    ...Object.keys(CATEGORY_KEYWORDS),
    '高端', '平价', '实用', '颜值', '性能', '拍照', '续航', '游戏',
    '便携', '轻奢', '经典', '学生', '上班族', '运动', '保暖', '创意',
  ];

  const found: string[] = [];
  for (const kw of allKeywords) {
    if (input.includes(kw) && !found.includes(kw)) {
      found.push(kw);
    }
  }
  return found;
}

/** 创建空意图 */
function createEmptyIntent(input: string, scenario: Scenario): UserIntent {
  return {
    scenario,
    keywords: extractKeywords(input),
    confidence: 0,
    missingFields: ['scenario'],
    rawInput: input,
    clarificationHistory: [],
  };
}

// ============================================================
// LLM 意图识别 (DeepSeek)
// 失败时抛异常，由调用方回退到上面的关键词规则 recognizeIntent
// ============================================================

const LLM_INTENT_SYSTEM_PROMPT = `你是「电商智能导购 Agent」的意图识别模块，负责把用户的自然语言购物需求解析成结构化 JSON。

两大场景：
- gift（送礼）：用户要给某人买礼物，需识别预算、赠送对象(recipient)、品类偏好(category)。
- 3c（比价）：用户要买数码产品，需识别预算、品类（游戏本/轻薄办公本/手机等）。

【最重要的一条】判断用户是在**点名具体商品**还是在**描述场景**：
- 点名具体商品(productTerm)：用户说出了某个可以直接去搜的商品名。
  例："推荐一支口红"→口红；"想买个吹风机"→吹风机；"有没有空气净化器"→空气净化器；
      "推荐个机械键盘"→机械键盘。
- 描述场景(productTerm = null)：用户只说了送谁、什么场合、什么品类偏好，没点名具体东西。
  例："送女友礼物"、"给爸妈买点东西"、"推荐个数码产品"、"预算500左右的礼物"。

这条判断决定后续行为，务必准确：
- productTerm 有值 → 只按这个商品名去商品库检索，**库里没有就直接告诉用户没有**，
  绝对不要用同类商品顶替。所以宁可不填，也不要把场景词、人群词("女友""父母")
  或泛品类词("美妆""数码")当 productTerm 填进来 —— 填错会导致明明有货却报"没有"。
- productTerm 为 null → 按场景给推荐，这类查询不存在"没有"的情况。

置信度与下一步决策规则（务必遵守）：
- confidence >= 80：nextAction = "cot"（信息充分，直接进入推荐）
- 50 <= confidence < 80：nextAction = "clarify"（信息不足，需要追问），并给出 followUpQuestion 和 followUpOptions（最多 4 个选项）
- confidence < 50 或无法理解：nextAction = "fallback"（降级为热门推荐）
- 但若 productTerm 有值：nextAction 必须是 "cot"（用户已说清要什么，不需要再追问）

字段说明：
- scenario: "gift" | "3c" | "unknown"
- budget: { min: number, max: number, label: string } 或 null
- recipient: "女友" | "男友" | "父母/长辈" | "同事/朋友" 或 null（仅 gift 场景需要）
- category: 品类中文名，如 "美妆护肤" | "数码产品" | "服饰包包" | "食品礼盒" | "游戏本" | "轻薄办公本" | "手机" 或 null
- productTerm: 用户点名的具体商品名，没有则 null（见上）
- keywords: 从原文提取的关键词数组（字符串）
- confidence: 0-100 的整数
- missingFields: 缺失字段数组，如 ["budget","recipient","category"]

只输出一个 JSON 对象，不要输出任何解释或多余文字。JSON 结构如下：
{"intent":{"scenario":"...","budget":{...}|null,"recipient":"..."|null,"category":"..."|null,"productTerm":"..."|null,"keywords":[],"confidence":0,"missingFields":[]},"nextAction":"cot"|"clarify"|"fallback","followUpQuestion":"..."|null,"followUpOptions":["..."]|null}`;

/**
 * 用 DeepSeek 识别意图 (支持追问场景的增量更新)
 * @param existingIntent 追问阶段传入已有意图，让 LLM 增量更新
 * @param acc 可选，用于累加真实 token 用量
 */
export async function recognizeIntentWithLLM(
  input: string,
  existingIntent?: UserIntent,
  acc?: LlmUsageAccumulator
): Promise<IntentResult> {
  let userContent: string;
  if (existingIntent) {
    userContent = `已有意图：${JSON.stringify(existingIntent)}\n用户本轮回答："${input}"\n请据此更新意图并给出 nextAction。`;
  } else {
    userContent = `用户输入："${input}"`;
  }

  const raw = await deepseekJson<any>(
    [
      { role: 'system', content: LLM_INTENT_SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    { temperature: 0.1 },
    acc
  );

  return normalizeLlmIntent(raw, input, existingIntent);
}

/** 校验并规范化 LLM 返回的意图，映射回 IntentResult */
function normalizeLlmIntent(
  raw: any,
  input: string,
  existingIntent?: UserIntent
): IntentResult {
  const obj = raw?.intent ?? raw ?? {};

  const scenario: Scenario =
    obj.scenario === 'gift' || obj.scenario === '3c' ? obj.scenario : 'unknown';

  let budget: BudgetRange | undefined;
  if (obj.budget && typeof obj.budget === 'object') {
    const min = Number(obj.budget.min);
    const max = Number(obj.budget.max);
    if (!Number.isNaN(min) && !Number.isNaN(max)) {
      budget = { min, max, label: obj.budget.label || `${min}-${max}元` };
    }
  }

  const recipient =
    typeof obj.recipient === 'string' && obj.recipient ? obj.recipient : undefined;
  const category =
    typeof obj.category === 'string' && obj.category ? obj.category : undefined;
  const keywords = Array.isArray(obj.keywords)
    ? obj.keywords.filter((k: unknown) => typeof k === 'string')
    : extractKeywords(input);

  let confidence = Math.round(Number(obj.confidence));
  if (Number.isNaN(confidence)) confidence = 50;
  confidence = Math.min(100, Math.max(0, confidence));

  const missingFields = Array.isArray(obj.missingFields)
    ? obj.missingFields.filter((f: unknown) => typeof f === 'string')
    : [];

  // 用户是否点名了具体商品 —— LLM 判定优先，词表扫描兜底(未配置 LLM 时)，
  // 且**不能**被 LLM 漏判掉: "推荐一支口红"里口红是明确的商品词，
  // 只靠 LLM 一个字段的准确率就决定要不要"如实说没有"，太脆。
  const productTerm = findProductTerm(
    input,
    keywords,
    typeof obj.productTerm === 'string' ? obj.productTerm : undefined
  );

  const intent: UserIntent = {
    scenario,
    budget,
    recipient,
    category,
    productTerm,
    keywords,
    confidence,
    missingFields,
    rawInput: input,
    clarificationHistory: existingIntent?.clarificationHistory ?? [],
  };

  let nextAction: IntentResult['nextAction'] = 'fallback';
  if (raw?.nextAction === 'cot' || raw?.nextAction === 'clarify' || raw?.nextAction === 'fallback') {
    nextAction = raw.nextAction;
  } else if (confidence >= 80) {
    nextAction = 'cot';
  } else if (confidence >= 50) {
    nextAction = 'clarify';
  }

  // 点名了具体商品就一定要进 CoT，覆盖 LLM 的判断。
  // LLM 是按"场景是否明确"打分的，而口红/吹风机/游戏机都不是场景词 ——
  // 实测 LLM 对"推荐一支口红"给出 nextAction=fallback(场景 unknown + 置信度低)，
  // 于是用户在商品库里明明有面膜、却因为说了"口红"而被推去热销榜。
  // 用户说了要什么，就是最明确的意图，没有理由降级。
  if (productTerm && nextAction !== 'cot') {
    nextAction = 'cot';
  }

  const followUpQuestion =
    typeof raw?.followUpQuestion === 'string' ? raw.followUpQuestion : undefined;
  const followUpOptions = Array.isArray(raw?.followUpOptions)
    ? raw.followUpOptions.filter((o: unknown) => typeof o === 'string')
    : undefined;

  return {
    intent,
    nextAction,
    followUpQuestion,
    followUpOptions,
    reasoningLog: [
      `[LLM意图识别] 场景=${scenario} 置信度=${confidence} 下一步=${nextAction}`,
    ],
  };
}

// ============================================================
// 评估工具: 10个测试用例
// ============================================================
export const TEST_CASES = [
  { id: 't01', input: '送女朋友生日礼物，预算2000左右', scenario: 'gift', expectedCategory: 'beauty' },
  { id: 't02', input: '7000元以内的游戏本', scenario: '3c', expectedCategory: 'laptop' },
  { id: 't03', input: '给妈妈买新年礼物，500以内', scenario: 'gift', expectedCategory: 'clothing' },
  { id: 't04', input: '送男友情人节礼物', scenario: 'gift', expectedCategory: 'digital' },
  { id: 't05', input: '性价比高的轻薄办公本', scenario: '3c', expectedCategory: 'laptop' },
  { id: 't06', input: '给长辈买礼物，实用为主', scenario: 'gift', expectedCategory: 'home' },
  { id: 't07', input: '5000左右的旗舰手机推荐', scenario: '3c', expectedCategory: 'phone' },
  { id: 't08', input: '送闺蜜生日礼物，300左右', scenario: 'gift', expectedCategory: 'beauty' },
  { id: 't09', input: '学生用的平价笔记本', scenario: '3c', expectedCategory: 'laptop' },
  { id: 't10', input: '送老婆结婚纪念日礼物，1万以内', scenario: 'gift', expectedCategory: 'beauty' },
];
