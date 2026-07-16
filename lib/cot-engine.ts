import { UserIntent, Product, ProductRecommendation, CoTResult, CoTStep, WeightBreakdown } from './types';
import { queryProducts, getHotProducts, productDB } from './product-db';
import { generateReasons } from './reason-generator';
import { getProductSource } from './product-source';

// ============================================================
// CoT（思维链）决策引擎
// 输入: 结构化用户需求 → 输出: Top-3推荐 + 推理过程
// ============================================================

/** 场景权重配置 */
const SCENARIO_WEIGHTS: Record<string, Record<string, number>> = {
  gift: {
    aesthetics: 0.30,
    reputation: 0.25,
    practicality: 0.20,
    price: 0.25,
    performance: 0.00,
    brandValue: 0.00,
    afterSales: 0.00,
  },
  '3c': {
    performance: 0.40,
    price: 0.35,
    brandValue: 0.15,
    afterSales: 0.10,
    aesthetics: 0.00,
    reputation: 0.00,
    practicality: 0.00,
  },
};

/** 价格评分函数: 预算范围内价格越低越好, 但也要考虑品质 */
function priceScore(price: number, budget?: { min: number; max: number }): number {
  if (!budget) return 7.0; // 无预算信息, 默认中等分
  const { min, max } = budget;

  if (price < min * 0.5) return 5.0; // 太便宜, 可能品质不足
  if (price < min) return 7.0;
  if (price <= max) {
    // 在预算范围内, 越接近上限性价比越高(一分钱一分货)
    const ratio = (price - min) / (max - min);
    return 7.0 + ratio * 2.5; // 7.0 ~ 9.5
  }
  if (price <= max * 1.2) return 6.0; // 略超预算
  return 3.0; // 远超预算
}

/**
 * CoT Step 1: 标签解析
 * 将用户需求转化为商品筛选标签
 */
function step1TagParsing(intent: UserIntent): { tags: string[]; categories: string[]; log: string } {
  const tags: string[] = [];
  const categories: string[] = [];

  if (intent.scenario === 'gift') {
    // 根据赠送对象推荐品类
    switch (intent.recipient) {
      case '女友':
        categories.push('beauty', 'clothing');
        tags.push('女友', '送礼');
        break;
      case '男友':
        categories.push('digital', 'clothing');
        tags.push('男友', '送礼');
        break;
      case '父母/长辈':
        categories.push('clothing', 'food', 'home');
        tags.push('长辈', '实用', '送礼');
        break;
      case '同事/朋友':
        categories.push('food', 'digital');
        tags.push('送礼', '实用');
        break;
      default:
        categories.push('beauty', 'digital', 'clothing', 'food');
        tags.push('送礼');
    }

    // 用户指定的品类优先
    if (intent.category) {
      const catMap: Record<string, string[]> = {
        '美妆护肤': ['beauty'],
        '数码产品': ['digital'],
        '服饰包包': ['clothing'],
        '食品礼盒': ['food'],
      };
      const mapped = catMap[intent.category];
      if (mapped) {
        categories.length = 0;
        categories.push(...mapped);
      }
    }

    tags.push(...intent.keywords.filter((k) => ['高端', '平价', '颜值', '实用', '轻奢', '经典'].includes(k)));
  } else {
    // 3C场景
    switch (intent.category) {
      case '游戏本':
        categories.push('laptop');
        tags.push('游戏本', 'RTX4060');
        break;
      case '轻薄办公本':
        categories.push('laptop');
        tags.push('轻薄本', '办公');
        break;
      case '手机':
        categories.push('phone');
        tags.push('手机');
        break;
      default:
        categories.push('laptop', 'phone');
    }
    tags.push(...intent.keywords.filter((k) => ['高性能', '性价比', '便携', '续航', '游戏'].includes(k)));
  }

  const log = `[Step1 标签解析] 品类: [${categories.join(', ')}] | 标签: [${tags.join(', ')}]`;
  return { tags, categories, log };
}

/**
 * CoT Step 2: 召回 (支持真实API + Mock双通道)
 * 从商品池中筛选符合条件的候选集
 */
async function step2Recall(
  categories: string[],
  tags: string[],
  budget?: { min: number; max: number }
): Promise<{ candidates: Product[]; log: string; source: string }> {
  const source = getProductSource();

  // 通过数据源抽象层查询 (Mock / 淘宝API / 京东API)
  const result = await source.search({
    categories,
    tags,
    minPrice: budget?.min ? Math.max(0, budget.min * 0.3) : undefined,
    maxPrice: budget?.max ? budget.max * 1.5 : undefined,
  });

  let candidates = result.products;

  // 如果候选太多, 按评分+销量预排序取前15
  if (candidates.length > 15) {
    candidates.sort((a, b) => b.rating * b.salesCount - a.rating * a.salesCount);
    candidates = candidates.slice(0, 15);
  }

  // 如果真实API候选太少, 用Mock数据补充
  if (candidates.length < 3 && source.name !== 'mock') {
    const relaxed = queryProducts({ categories, minRating: 4.0 });
    for (const p of relaxed) {
      if (!candidates.find((c) => c.id === p.id)) {
        candidates.push(p);
      }
    }
  }

  // 如果Mock候选也太少, 放宽条件
  if (candidates.length < 3) {
    const relaxed = queryProducts({ categories, minRating: 4.0 });
    for (const p of relaxed) {
      if (!candidates.find((c) => c.id === p.id)) {
        candidates.push(p);
      }
    }
  }

  const log = `[Step2 召回] 候选商品数: ${candidates.length} | 数据源: ${result.source} | 品类: [${categories.join(', ')}]`;
  return { candidates, log, source: result.source };
}

/**
 * CoT Step 3: 加权排序
 * 根据场景权重对候选商品排序
 */
function step3WeightedRanking(
  candidates: Product[],
  scenario: string,
  budget?: { min: number; max: number }
): { rankings: { product: Product; totalScore: number; breakdown: WeightBreakdown[] }[]; log: string } {
  const weights = SCENARIO_WEIGHTS[scenario] || SCENARIO_WEIGHTS['gift'];

  const rankings = candidates.map((product) => {
    const breakdown: WeightBreakdown[] = [];
    let totalScore = 0;

    // 各维度加权评分
    const dimMap: Record<string, { weight: number; score: number }> = {
      aesthetics: { weight: weights.aesthetics || 0, score: product.scores.aesthetics },
      reputation: { weight: weights.reputation || 0, score: product.scores.reputation },
      practicality: { weight: weights.practicality || 0, score: product.scores.practicality },
      performance: { weight: weights.performance || 0, score: product.scores.performance },
      brandValue: { weight: weights.brandValue || 0, score: product.scores.brandValue },
      afterSales: { weight: weights.afterSales || 0, score: product.scores.afterSales },
      price: { weight: weights.price || 0, score: priceScore(product.price, budget) },
    };

    for (const [dim, { weight, score }] of Object.entries(dimMap)) {
      if (weight > 0) {
        const weightedScore = weight * score;
        breakdown.push({
          dimension: dim,
          weight: Math.round(weight * 100),
          score: Math.round(score * 10) / 10,
          weightedScore: Math.round(weightedScore * 100) / 100,
        });
        totalScore += weightedScore;
      }
    }

    return { product, totalScore, breakdown };
  });

  // 按总分降序排列
  rankings.sort((a, b) => b.totalScore - a.totalScore);

  const top3Names = rankings.slice(0, 3).map((r) => r.product.name).join(', ');
  const log = `[Step3 加权排序] 场景: ${scenario} | Top-3: [${top3Names}]`;

  return { rankings, log };
}

/**
 * CoT Step 4: 理由生成
 * 将排序依据翻译为自然语言
 */
function step4ReasonGeneration(
  top3: { product: Product; totalScore: number; breakdown: WeightBreakdown[] }[],
  allCandidates: Product[]
): { recommendations: ProductRecommendation[]; log: string } {
  const competitors = allCandidates.filter((c) => !top3.find((t) => t.product.id === c.id));

  const recommendations: ProductRecommendation[] = top3.map((item, index) => {
    const reasons = generateReasons(item.product, item.breakdown, competitors, index);
    return {
      product: item.product,
      rank: index + 1,
      totalScore: Math.round(item.totalScore * 100) / 100,
      weightBreakdown: item.breakdown,
      reasons,
    };
  });

  const log = `[Step4 理由生成] 已为Top-${recommendations.length}推荐生成理由`;
  return { recommendations, log };
}

/**
 * 主入口: 执行完整CoT推理链 (异步, 支持真实API数据源)
 */
export async function runCoT(intent: UserIntent): Promise<CoTResult> {
  const steps: CoTStep[] = [];
  const startTime = Date.now();

  // Step 1: 标签解析
  let stepStart = Date.now();
  const { tags, categories, log: log1 } = step1TagParsing(intent);
  steps.push({
    step: 1,
    name: '标签解析',
    description: '将用户需求转化为商品筛选标签',
    details: `品类: ${categories.join(', ')} | 标签: ${tags.join(', ')}`,
    duration: Date.now() - stepStart,
  });

  // Step 2: 召回 (async — 可能调用淘宝/京东API)
  stepStart = Date.now();
  const { candidates, log: log2, source: dataSource } = await step2Recall(categories, tags, intent.budget);
  steps.push({
    step: 2,
    name: '商品召回',
    description: `从${dataSource === 'mock' ? productDB.length : '全网'}件商品中筛选候选集`,
    details: `召回 ${candidates.length} 件候选商品 (数据源: ${dataSource})`,
    duration: Date.now() - stepStart,
  });

  // 兜底检查
  if (candidates.length === 0) {
    const source = getProductSource();
    const fallbackProducts = await source.getHotProducts(intent.scenario, 5);
    const fallbackRecs: ProductRecommendation[] = fallbackProducts.map((p, i) => ({
      product: p,
      rank: i + 1,
      totalScore: 0,
      weightBreakdown: [],
      reasons: [{
        type: 'summary' as const,
        emoji: '📊',
        text: `热销Top${i + 1}：${p.name}，${p.salesCount.toLocaleString()}人已购买`,
      }],
    }));

    steps.push({
      step: 3,
      name: '兜底降级',
      description: '候选集为空，触发降级策略',
      details: `推荐热销Top-5商品 (数据源: ${source.name})`,
      duration: Date.now() - stepStart,
    });

    return {
      recommendations: fallbackRecs,
      confidence: 30,
      reasoningTrace: steps,
      fallbackTriggered: true,
    };
  }

  // Step 3: 加权排序
  stepStart = Date.now();
  const { rankings, log: log3 } = step3WeightedRanking(candidates, intent.scenario, intent.budget);
  steps.push({
    step: 3,
    name: '加权排序',
    description: `使用${intent.scenario === 'gift' ? '送礼' : '3C比价'}场景权重重新排序`,
    details: log3,
    duration: Date.now() - stepStart,
  });

  // Step 4: 理由生成
  stepStart = Date.now();
  const top3 = rankings.slice(0, 3);
  const allProducts = rankings.map((r) => r.product);
  const { recommendations, log: log4 } = step4ReasonGeneration(top3, allProducts);
  steps.push({
    step: 4,
    name: '理由生成',
    description: '为Top-3推荐生成可解释理由',
    details: log4,
    duration: Date.now() - stepStart,
  });

  // 计算整体置信度
  const avgScore = top3.reduce((sum, r) => sum + r.totalScore, 0) / top3.length;
  let confidence = Math.round(avgScore / 10 * 100); // 归一化到0-100
  confidence = Math.min(100, Math.max(0, confidence));

  // 兜底: 置信度过低
  if (confidence < 60 && intent.confidence < 70) {
    const source = getProductSource();
    const fallbackProducts = await source.getHotProducts(intent.scenario, 5);
    const fallbackRecs: ProductRecommendation[] = fallbackProducts.map((p, i) => ({
      product: p,
      rank: i + 1,
      totalScore: 0,
      weightBreakdown: [],
      reasons: [{
        type: 'summary' as const,
        emoji: '📊',
        text: `热销Top${i + 1}：${p.name}，大家都在买的爆款`,
      }],
    }));

    return {
      recommendations: fallbackRecs,
      confidence: Math.round(confidence * 0.7),
      reasoningTrace: steps,
      fallbackTriggered: true,
    };
  }

  return {
    recommendations,
    confidence,
    reasoningTrace: steps,
    fallbackTriggered: false,
  };
}

/**
 * 预估Token消耗 (用于成本统计)
 */
export function estimateTokens(intent: UserIntent, result: CoTResult): {
  intentRecognition: number;
  cotReasoning: number;
  reasonGeneration: number;
  total: number;
  templateSaved: number;
} {
  // 意图识别阶段: 输入+结构化输出
  const intentRecognition = intent.rawInput.length * 1.5 + 200;

  // CoT推理: 4步推理日志
  const cotReasoning = result.reasoningTrace.reduce(
    (sum, step) => sum + step.description.length + step.details.length,
    0
  ) * 1.2 + 300;

  // 理由生成: 每条推荐3条理由
  const reasonGeneration = result.recommendations.reduce(
    (sum, rec) => sum + rec.reasons.reduce((s, r) => s + r.text.length, 0),
    0
  ) * 1.3 + 150;

  const total = intentRecognition + cotReasoning + reasonGeneration;
  // 模板化节省约40%
  const templateSaved = Math.round(total * 0.4);

  return {
    intentRecognition: Math.round(intentRecognition),
    cotReasoning: Math.round(cotReasoning),
    reasonGeneration: Math.round(reasonGeneration),
    total: Math.round(total),
    templateSaved,
  };
}
