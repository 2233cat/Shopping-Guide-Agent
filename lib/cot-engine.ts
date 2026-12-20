import { UserIntent, Product, ProductRecommendation, CoTResult, CoTStep, WeightBreakdown } from './types';
import { generateReasons, generateReasonsWithLLM } from './reason-generator';
import { getProductSource } from './product-source';
import { isDeepSeekConfigured, LlmUsageAccumulator } from './deepseek';
import { findProductTerm } from './product-terms';
import { recallCandidates, llmSelectProducts } from './product-ranking';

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
 *
 * 同时判定这是**精确查询**还是**模糊查询** —— 两者的后续行为完全不同
 * (精确: 只认商品名，没有就说没有；模糊: 按场景给相关推荐)，
 * 所以这一步的结论必须来自意图识别，不能在这里重新猜。
 */
function step1TagParsing(intent: UserIntent): { tags: string[]; categories: string[]; keyword?: string; log: string } {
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
    // 3C场景 (用 includes 兼容 LLM 返回的各种品类写法)
    const cat = intent.category ?? '';
    if (cat.includes('手机')) {
      categories.push('phone');
      tags.push('手机');
    } else if (cat.includes('游戏本') || cat.includes('游戏')) {
      categories.push('laptop');
      tags.push('游戏本', 'RTX4060');
    } else if (cat.includes('轻薄') || cat.includes('办公')) {
      categories.push('laptop');
      tags.push('轻薄本', '办公');
    } else {
      // 通用笔记本 (如"笔记本电脑"/"笔记本"/"电脑") 或品类未知:
      // 只召回笔记本，不混入手机，避免"推荐笔记本却第一是手机"
      categories.push('laptop');
    }
    tags.push(...intent.keywords.filter((k) => ['高性能', '性价比', '便携', '续航', '游戏'].includes(k)));
  }

  // 用户点名了具体商品时走精确查询。
  // 以意图识别的结论为准(LLM 判定 + 词表兜底，见 lib/product-terms.ts)，
  // 仅在其缺位时补扫一次 —— 两边对同一句话给出不同判断会让"没有"说不出口。
  const keyword = intent.productTerm || findProductTerm(intent.rawInput, intent.keywords);

  const log = keyword
    ? `[Step1 标签解析] 精确查询，商品词: "${keyword}" (只按商品名检索，不做同类替补)`
    : `[Step1 标签解析] 模糊查询 | 品类: [${categories.join(', ')}] | 标签: [${tags.join(', ')}]`;
  return { tags, categories, keyword, log };
}

/** Step2 召回所需的上下文 (参数多，打包传递) */
interface RecallContext {
  categories: string[];
  tags: string[];
  budget?: { min: number; max: number };
  keyword?: string;
  rawInput: string;
  keywords: string[];
}

/** 候选集里占多数的来源，用作日志里的"数据源"标签 */
function dominantSource(products: Product[]): string {
  const counts = new Map<string, number>();
  for (const p of products) {
    const s = p.source || 'mock';
    counts.set(s, (counts.get(s) || 0) + 1);
  }
  let best = 'mock';
  let bestN = 0;
  for (const [s, n] of counts) {
    if (n > bestN) { best = s; bestN = n; }
  }
  return best;
}

/**
 * CoT Step 2: 召回
 *
 * 两条互不相同的路径，语义上不能混:
 *
 * A. **精确查询** (用户点名了具体商品，如"口红""吹风机")
 *    只 grep 商品名，不带品类/标签。命中 0 条就返回空，由上层如实告知 ——
 *    用户点名要口红时，品类过滤只会帮倒忙(类目判错就彻底没结果)。
 *
 * B. **宽召回** (其余情况)
 *    从数据源全量商品池里按相关性打分取前 N 条，**不做硬过滤**。
 *    旧实现在这里用 categories/tags 硬筛，判错就再没有补救机会 ——
 *    而"判断相关性"本来就不该由规则来做。现在只要沾边就留在候选表里，
 *    交给下一步的 LLM 精选去判断，规则只保证"正确商品没被提前枪毙"。
 */
async function step2Recall(
  ctx: RecallContext
): Promise<{ candidates: Product[]; log: string; source: string }> {
  const source = getProductSource();

  // ---- A. 精确查询 ----
  if (ctx.keyword) {
    const minPrice = ctx.budget?.min ? Math.max(0, ctx.budget.min * 0.3) : undefined;
    const maxPrice = ctx.budget?.max ? ctx.budget.max * 1.5 : undefined;
    const result = await source.search({ keyword: ctx.keyword, minPrice, maxPrice });
    const candidates = result.products.slice(0, 15);
    const log =
      `[Step2 召回] 候选商品数: ${candidates.length} | 数据源: ${result.source} | ` +
      `精确商品词: "${ctx.keyword}"`;
    return { candidates, log, source: result.source };
  }

  // ---- B. 宽召回 ----
  const pool = source.catalog();

  // 数据源没有可枚举的库存时(理论上不会 —— 工厂至少会接一个 Mock 兜底)，
  // 退回 search 老路，保证还能出结果
  if (pool.length === 0) {
    const result = await source.search({
      categories: ctx.categories,
      tags: ctx.tags,
      pageSize: 50,
    });
    const log = `[Step2 召回] 候选商品数: ${result.products.length} | 数据源: ${result.source} | 商品池为空，退回条件检索`;
    return { candidates: result.products.slice(0, 50), log, source: result.source };
  }

  // 预算只设一道很松的闸: 上下各放宽到 0.2x / 3x。
  // 目的是挡住"预算 2000 却推 ¥9999"这种荒谬结果，而不是做精确筛选 ——
  // 精确的价格判断在 scoreRelevance 里是扣分项，在 step3 里还有 priceScore。
  let usable = pool;
  if (ctx.budget) {
    const lo = ctx.budget.min * 0.2;
    const hi = ctx.budget.max * 3;
    const within = pool.filter((p) => p.price >= lo && p.price <= hi);
    // 闸门卡得太死就干脆别关 —— 宁可让 LLM 看到超预算的，也别让它没得挑
    if (within.length >= 10) usable = within;
  }

  const candidates = recallCandidates(usable, {
    rawInput: ctx.rawInput,
    keywords: ctx.keywords,
    categories: ctx.categories,
    tags: ctx.tags,
    budget: ctx.budget,
  });

  const src = dominantSource(candidates);
  const log =
    `[Step2 召回] 候选商品数: ${candidates.length}/${usable.length} | 数据源: ${src} | ` +
    `品类: [${ctx.categories.join(', ')}] | 标签: [${ctx.tags.join(', ')}]`;
  return { candidates, log, source: src };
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
async function step4ReasonGeneration(
  top3: { product: Product; totalScore: number; breakdown: WeightBreakdown[] }[],
  allCandidates: Product[],
  intent: UserIntent,
  acc?: LlmUsageAccumulator
): Promise<{ recommendations: ProductRecommendation[]; log: string }> {
  const competitors = allCandidates.filter((c) => !top3.find((t) => t.product.id === c.id));
  const useLLM = isDeepSeekConfigured();

  const recommendations: ProductRecommendation[] = [];
  for (let index = 0; index < top3.length; index++) {
    const item = top3[index];
    let reasons;
    if (useLLM) {
      try {
        reasons = await generateReasonsWithLLM(
          item.product, item.breakdown, competitors, index, intent, acc
        );
      } catch (error) {
        console.warn('[ReasonGen] DeepSeek 调用失败，回退到模板:', error);
        reasons = generateReasons(item.product, item.breakdown, competitors, index, intent);
      }
    } else {
      reasons = generateReasons(item.product, item.breakdown, competitors, index, intent);
    }

    recommendations.push({
      product: item.product,
      rank: index + 1,
      totalScore: Math.round(item.totalScore * 100) / 100,
      weightBreakdown: item.breakdown,
      reasons,
    });
  }

  const log = `[Step4 理由生成] 已为Top-${recommendations.length}推荐生成理由${useLLM ? ' (LLM)' : ' (模板)'}`;
  return { recommendations, log };
}

/**
 * 主入口: 执行完整CoT推理链 (异步, 支持真实API数据源)
 */
export async function runCoT(intent: UserIntent, acc?: LlmUsageAccumulator): Promise<CoTResult> {
  const steps: CoTStep[] = [];

  // Step 1: 标签解析
  let stepStart = Date.now();
  const { tags, categories, keyword } = step1TagParsing(intent);
  steps.push({
    step: 1,
    name: '标签解析',
    description: '将用户需求转化为商品筛选标签',
    details: keyword
      ? `精确商品词: ${keyword}`
      : `品类: ${categories.join(', ')} | 标签: ${tags.join(', ')}`,
    duration: Date.now() - stepStart,
  });

  // Step 2: 召回 (async — 可能调用淘宝/京东API)
  stepStart = Date.now();
  const { candidates, log: log2 } = await step2Recall({
    categories,
    tags,
    budget: intent.budget,
    keyword,
    rawInput: intent.rawInput,
    keywords: intent.keywords,
  });
  steps.push({
    step: 2,
    name: '商品召回',
    description: keyword
      ? `按商品名精确检索「${keyword}」`
      : `按相关性从 ${candidates.length} 件候选商品中宽召回 (不做硬过滤)`,
    details: log2,
    duration: Date.now() - stepStart,
  });

  // 精确查询没命中: 如实告知，不要拿"热销榜"或同类商品凑数 ——
  // 用户要口红就给一张面膜，比说"没有"更糟。
  if (candidates.length === 0 && keyword) {
    steps.push({
      step: 3,
      name: '无匹配结果',
      description: '商品库中没有该商品词对应的商品',
      details: `「${keyword}」无匹配商品，不降级到同类或热销商品`,
      duration: Date.now() - stepStart,
    });
    return {
      recommendations: [],
      confidence: 0,
      reasoningTrace: steps,
      fallbackTriggered: false,
      notFound: { term: keyword },
    };
  }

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

  // Step 3: 语义精选 (LLM) → 加权排序
  //
  // 分工: **LLM 决定"选谁"，规则决定"怎么排"**。
  // LLM 读商品标题判断相关性，这是规则做不到的(它只会查类目表和标签词表)；
  // 而排序交给加权打分，是因为推荐理由要引用 weightBreakdown 和名次，
  // 让 LLM 自由排序会让"综合评分最高"这类理由与分数自相矛盾。
  // 精确查询不走精选: 用户已经指名道姓，不存在"挑哪个"的问题。
  stepStart = Date.now();
  let picks = candidates;
  let selectDetail = '';
  let step3Name = '加权排序';

  if (!keyword) {
    const llmPicked = await llmSelectProducts(candidates, intent, acc);
    if (llmPicked) {
      picks = llmPicked;
      step3Name = '语义精选';
      selectDetail =
        `从 ${candidates.length} 件候选中按语义选出 ${picks.length} 件: ` +
        `[${picks.map((p) => p.name.substring(0, 18)).join(', ')}] | `;
    } else {
      selectDetail = `语义精选不可用(未配置 DeepSeek 或调用失败)，按规则打分排序 | `;
    }
  }

  const { rankings, log: log3 } = step3WeightedRanking(picks, intent.scenario, intent.budget);
  steps.push({
    step: 3,
    name: step3Name,
    description: keyword
      ? `使用${intent.scenario === 'gift' ? '送礼' : '3C比价'}场景权重排序精确查询结果`
      : `${step3Name === '语义精选' ? 'LLM 按语义挑选候选' : '规则打分排序'} + ${intent.scenario === 'gift' ? '送礼' : '3C比价'}场景权重排序`,
    details: selectDetail + log3,
    duration: Date.now() - stepStart,
  });

  // Step 4: 理由生成
  stepStart = Date.now();
  const top3 = rankings.slice(0, 3);
  // 竞品池用**召回候选**而不是只被选中的几件: 精选后 picks 最多 5 条，
  // 拿它们当竞品池的话"相比 X 贵了 ¥Y"这类对比理由就没料可写了。
  // step4 内部会剔除 top3 自身，直接把 candidates 丢进去即可。
  const { recommendations, log: log4 } = await step4ReasonGeneration(top3, candidates, intent, acc);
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
