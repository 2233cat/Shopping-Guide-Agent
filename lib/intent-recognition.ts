import { UserIntent, IntentResult, Scenario, BudgetRange, ClarificationQA } from './types';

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

  // 如果场景识别失败, 降级
  if (scenario === 'unknown' || scenarioScore < 15) {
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

  // ——— 第四步: 决策下一步 ———
  const intent: UserIntent = {
    scenario,
    budget,
    recipient,
    category,
    keywords,
    confidence,
    missingFields,
    rawInput: input,
    clarificationHistory: [],
  };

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
