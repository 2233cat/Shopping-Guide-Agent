import { Product, Reason, WeightBreakdown } from './types';
import { deepseekJson, LlmUsageAccumulator } from './deepseek';

// ============================================================
// 推荐理由生成器
// 输入: 商品 + 权重明细 → 输出: 3种风格的理由气泡
// ============================================================

/** 维度中文名映射 */
const DIMENSION_NAMES: Record<string, string> = {
  aesthetics: '颜值外观',
  reputation: '用户口碑',
  practicality: '实用性',
  performance: '性能表现',
  brandValue: '品牌价值',
  afterSales: '售后保障',
  price: '价格优势',
};

/** 总结型理由模板 */
function generateSummaryReason(
  product: Product,
  breakdown: WeightBreakdown[]
): string {
  // 找到得分最高的维度
  const sorted = [...breakdown].sort((a, b) => b.weightedScore - a.weightedScore);
  const topDim = sorted[0];
  const topDimName = DIMENSION_NAMES[topDim.dimension] || topDim.dimension;

  const templates = [
    `综合来看，**${product.name}** 是最适合你的选择，在 **${topDimName}** 方面表现尤为突出。`,
    `综合评分最高！**${product.name}** 凭借出色的 **${topDimName}**，成为本轮首选推荐。`,
    `各方面均衡且 **${topDimName}** 亮眼，**${product.name}** 值得入手。`,
  ];

  return templates[Math.floor(Math.random() * templates.length)];
}

/** 对比型理由模板 */
function generateComparisonReason(
  product: Product,
  breakdown: WeightBreakdown[],
  competitors: Product[],
  rank: number
): string {
  // 找一个同品类价格相近的竞品
  const similar = competitors.find(
    (c) => c.category === product.category &&
      Math.abs(c.price - product.price) / product.price < 0.5
  );

  if (similar) {
    const priceDiff = product.price - similar.price;
    const diffText = priceDiff > 0
      ? `贵了 **¥${priceDiff}**`
      : `便宜了 **¥${Math.abs(priceDiff)}**`;

    // 找产品最突出的维度
    const topStrength = [...breakdown].sort((a, b) => b.weightedScore - a.weightedScore)[0];
    const strengthName = DIMENSION_NAMES[topStrength.dimension] || topStrength.dimension;

    return `相比 **${similar.name}**，**${product.name}** ${diffText}，但 **${strengthName}** 更胜一筹。`;
  }

  // 没有合适竞品, 用通用对比
  const sorted = [...breakdown].sort((a, b) => b.weightedScore - a.weightedScore);
  const dim1 = DIMENSION_NAMES[sorted[0]?.dimension] || '综合';
  const dim2 = DIMENSION_NAMES[sorted[1]?.dimension] || '性价比';

  return `在同价位段商品中，**${product.name}** 的 **${dim1}** 和 **${dim2}** 组合最具竞争力。`;
}

/** 避坑型理由模板 */
function generateAvoidanceReason(
  product: Product,
  intent?: { scenario: string; recipient?: string }
): string {
  const scenario = intent?.scenario || 'gift';

  if (scenario === 'gift') {
    const recipient = intent?.recipient || 'TA';
    const templates = [
      `考虑到是送给 **${recipient}**，不建议选择过于廉价的商品，**${product.name}** 品质有保障，送礼体面。`,
      `送礼讲究心意，**${product.name}** 在口碑和颜值上都经得起考验，不容易踩雷。`,
      `给 **${recipient}** 选礼物最怕"华而不实"，**${product.name}** 兼顾实用与档次，稳妥之选。`,
    ];
    return templates[Math.floor(Math.random() * templates.length)];
  }

  // 3C场景
  const templates = [
    `很多低价产品售后没保障，**${product.name}** 品牌售后完善，买得放心。`,
    `同配置的杂牌产品虽然便宜，但品控堪忧，**${product.name}** 做工扎实，不容易翻车。`,
    `考虑到你的使用需求，不建议为了省钱牺牲性能，**${product.name}** 各方面都够用且不浪费。`,
  ];
  return templates[Math.floor(Math.random() * templates.length)];
}

/**
 * 主入口: 为商品生成3条不同风格的理由
 */
export function generateReasons(
  product: Product,
  breakdown: WeightBreakdown[],
  competitors: Product[],
  rank: number,
  intent?: { scenario: string; recipient?: string }
): Reason[] {
  return [
    {
      type: 'summary',
      emoji: '🎯',
      text: generateSummaryReason(product, breakdown),
    },
    {
      type: 'comparison',
      emoji: '🔍',
      text: generateComparisonReason(product, breakdown, competitors, rank),
    },
    {
      type: 'avoidance',
      emoji: '💡',
      text: generateAvoidanceReason(product, intent),
    },
  ];
}

// ============================================================
// LLM 理由生成 (DeepSeek)
// 失败时抛异常，由调用方回退到上面的模板 generateReasons
// ============================================================

const LLM_REASON_SYSTEM_PROMPT = `你是「电商智能导购 Agent」的推荐理由生成器。根据商品信息与评分维度，为该商品生成 3 条简短、可信、个性化的推荐理由。

要求：
1. 每条理由不超过 50 字。
2. 三条理由类型固定为：
   - summary（总结型，emoji 🎯）：说明综合表现与最突出优势。
   - comparison（对比型，emoji 🔍）：与同价位竞品对比，突出差异化优势。
   - avoidance（避坑型，emoji 💡）：结合用户场景说明为什么这个选择不会踩坑。
3. 语气自然、口语化、有说服力，避免套话。
4. 只输出一个 JSON 数组，不要输出任何多余文字，格式：
[{"type":"summary","emoji":"🎯","text":"..."},{"type":"comparison","emoji":"🔍","text":"..."},{"type":"avoidance","emoji":"💡","text":"..."}]`;

/**
 * 用 DeepSeek 为商品生成 3 条推荐理由
 * @param acc 可选，用于累加真实 token 用量
 */
export async function generateReasonsWithLLM(
  product: Product,
  breakdown: WeightBreakdown[],
  competitors: Product[],
  rank: number,
  intent?: { scenario: string; recipient?: string },
  acc?: LlmUsageAccumulator
): Promise<Reason[]> {
  const dimText = breakdown
    .filter((w) => w.weight > 0)
    .map((w) => `${DIMENSION_NAMES[w.dimension] || w.dimension}: ${w.score}分(权重${w.weight}%)`)
    .join('、');

  const competitorText = competitors
    .slice(0, 3)
    .map((c) => `${c.name} ¥${c.price}`)
    .join('；');

  const scenarioName = intent?.scenario === 'gift' ? '送礼' : '3C比价';
  const recipientText = intent?.recipient ? `，赠送对象：${intent.recipient}` : '';

  const userContent = `商品：${product.name}
品牌：${product.brand}
价格：¥${product.price}（原价 ¥${product.originalPrice}）
评分维度：${dimText}
场景：${scenarioName}${recipientText}
同品类竞品：${competitorText || '无'}
排名：第 ${rank + 1} 名

请生成 3 条推荐理由。`;

  const raw = await deepseekJson<Array<{ type?: unknown; emoji?: unknown; text?: unknown }>>(
    [
      { role: 'system', content: LLM_REASON_SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    { temperature: 0.6 },
    acc
  );

  // 校验/规范化，条数不足 3 时用模板补齐
  const validTypes: Reason['type'][] = ['summary', 'comparison', 'avoidance'];
  const fallbackEmojis = ['🎯', '🔍', '💡'];
  const templateReasons = generateReasons(product, breakdown, competitors, rank, intent);
  const list = Array.isArray(raw) ? raw : [];

  return validTypes.map((type, i) => {
    const item = list[i] ?? {};
    const text =
      typeof item.text === 'string' && item.text.trim()
        ? item.text.trim().slice(0, 60)
        : templateReasons[i]?.text || '这款商品值得入手';
    const emoji =
      typeof item.emoji === 'string' && item.emoji ? item.emoji : fallbackEmojis[i];
    return { type, emoji, text };
  });
}

/**
 * 生成单条简短理由 (用于卡片摘要)
 */
export function generateShortReason(product: Product, breakdown: WeightBreakdown[]): string {
  const sorted = [...breakdown].sort((a, b) => b.weightedScore - a.weightedScore);
  const top1 = sorted[0];
  const top2 = sorted[1];

  const dim1 = DIMENSION_NAMES[top1?.dimension] || '综合';
  const dim2 = DIMENSION_NAMES[top2?.dimension] || '性价比';

  return `${dim1}出色 + ${dim2}优秀`;
}
