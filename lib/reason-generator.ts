import { Product, Reason, WeightBreakdown } from './types';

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
