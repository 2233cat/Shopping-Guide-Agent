// ============================================================
// 粗召回 + LLM 精选
//
// 为什么要有这一层: 旧链路里"哪些商品能进候选集"完全由硬编码规则决定
// (类目映射表 + 标签词表 + 加权公式)，LLM 只负责入口解析意图、出口写理由。
// 于是正确商品经常在召回阶段就被规则枪毙 —— 类目判错、标签词表对不上、
// 中文跨词误命中 —— 下游再聪明也没见过它。实测 1834 条真实商品里
// "数码"桶有 604 条而只有 10 条真是数码，就是这一类静默失效。
//
// 现在按 IR 的标准分工重排:
//   规则管召回 —— 便宜、确定、高召回。二元组字面重合 + 类目/标签/预算
//                折算成分数取前 N 条，**不做硬过滤**，正确商品不会被提前枪毙。
//   模型管精度 —— 把紧凑候选表(约 4k token)交给 DeepSeek 按语义挑 3-5 个，
//                **只返回 id**，服务端再校验 id 必须落在候选集里。
//
// 只让 LLM 返回 id 是关键: 让它自由生成商品名，它一定会编出库里不存在的型号，
// 而 id 不在候选表里就直接丢弃，幻觉没有出口。
// 反过来全库 1834 条直接塞进去要约 10 万 token，所以粗召回这一层也省不掉。
// ============================================================

import { Product, UserIntent } from './types';
import { deepseekJson, isDeepSeekConfigured, LlmUsageAccumulator } from './deepseek';

/** 送进 LLM 的候选条数上限 (约 80 × 60 字 ≈ 4k token) */
export const RECALL_LIMIT = 80;

/** LLM 最多挑几个 */
const MAX_PICKS = 5;
/** LLM 一个都没挑出来时，退回规则排序取前几名 */
export const FALLBACK_TOP_N = 3;

/**
 * 高频意图词，做字面重合时忽略。
 * 这些词几乎出现在每一条用户输入里，留着只会让候选排序带上系统性噪声。
 */
const STOP_BIGRAMS = new Set([
  '推荐', '想要', '想买', '买个', '买一', '一个', '一款', '什么', '怎么',
  '帮我', '我的', '可以', '有没', '没有', '介绍', '一下', '适合', '想要',
  '有没有', '给我', '看看', '最近', '比较', '哪个', '哪些', '就是', '而且',
]);

/**
 * 把用户原话拆成可做字面匹配的片段。
 *
 * 中文没有词边界，这里用**二元组**做代理 (CJK 检索的常规做法)：
 * "适合打游戏的笔记本" → 适合/合打/打游/游戏/戏的/的笔/笔记/记本。
 * 不需要分词器，而且天然容忍"游戏本"vs"游戏笔记本"这类词形差异。
 *
 * 英文数字串 (RTX4060 / M3 / i9) 整串保留 —— 拆成二元组反而会
 * 让 "RT"/"TX" 这种碎片到处误命中。
 */
export function queryTokens(raw: string): string[] {
  const tokens = new Set<string>();

  for (const run of raw.match(/[一-龥]+/g) || []) {
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!STOP_BIGRAMS.has(bg)) tokens.add(bg);
    }
  }
  for (const run of raw.match(/[a-zA-Z0-9]{2,}/g) || []) {
    tokens.add(run.toLowerCase());
  }

  return [...tokens];
}

export interface RecallOptions {
  /** 用户原话，用于字面重合打分 */
  rawInput: string;
  /** 意图解析出的关键词 (比原话二元组更可信) */
  keywords?: string[];
  /** 候选品类桶 (来自 step1TagParsing) */
  categories?: string[];
  /** 候选标签 (软偏好，不是门槛) */
  tags?: string[];
  budget?: { min: number; max: number };
}

/** 商品的可检索文本 */
function haystack(p: Product): string {
  return `${p.name} ${p.subCategory} ${p.brand} ${p.tags.join(' ')}`.toLowerCase();
}

/**
 * 相关性打分 —— 只排序，不过滤。
 *
 * 各档权重刻意拉开: 意图关键词 > 用户原话字面 > 类目 > 标签 > 预算 > 热度。
 * 前两档是"用户到底在说什么"，后三档是"在这个语境下哪个更合适"。
 */
export function scoreRelevance(p: Product, opts: RecallOptions): number {
  const hay = haystack(p);
  let score = 0;

  // 1. 用户原话的字面重合 (每命中一个二元组 +1)
  for (const tok of queryTokens(opts.rawInput)) {
    if (hay.includes(tok)) score += 1;
  }

  // 2. 意图解析出的关键词: 已确认是用户关心的词，权重是原话的 3 倍
  for (const kw of opts.keywords || []) {
    if (kw.length >= 2 && hay.includes(kw.toLowerCase())) score += 3;
  }

  // 3. 类目命中
  if (opts.categories?.length && opts.categories.includes(p.category)) score += 4;

  // 4. 标签命中 (双向包含，与 filterProducts 同一套口径)
  for (const t of opts.tags || []) {
    if (p.tags.some((pt) => pt.includes(t) || t.includes(pt)) || p.name.includes(t)) {
      score += 2;
    }
  }

  // 5. 预算贴合: 区间内加分，超出越多扣得越狠 —— 但**只扣分不排除**，
  //    免得"预算写低了"直接把正确商品整个筛掉。
  if (opts.budget) {
    const { min, max } = opts.budget;
    if (p.price >= min && p.price <= max) score += 4;
    else if (p.price > max) score -= Math.min(8, (p.price - max) / Math.max(1, max) * 6);
    else score -= Math.min(4, (min - p.price) / Math.max(1, min) * 3);
  }

  // 6. 热度/口碑微调 —— 只用来打破同分，量级压在 1 分以内
  score += Math.min(0.8, Math.log10(p.salesCount + 1) * 0.15) + p.rating * 0.04;

  return score;
}

/**
 * 粗召回: 从商品池里取相关性最高的 N 条。
 *
 * 高召回优先 —— 只要沾边就留在候选表里，让 LLM 有机会看到它。
 * 旧实现的毛病正相反: 用硬过滤在召回阶段做精度判断，判错了就再没有补救机会。
 */
export function recallCandidates(
  pool: Product[],
  opts: RecallOptions,
  limit: number = RECALL_LIMIT
): Product[] {
  const scored = pool.map((p) => ({ p, s: scoreRelevance(p, opts) }));
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.p);
}

/** LLM 精选结果 */
export interface LlmPick {
  id: string;
  reason: string;
}

/** 候选表 → 送进 prompt 的紧凑投影 (只留判断相关性需要的字段) */
function toCompactTable(candidates: Product[]): string {
  return candidates
    .map((p) =>
      [p.id, p.name, p.brand, p.subCategory || p.category, `¥${p.price}`].join(' | ')
    )
    .join('\n');
}

interface LlmSelectResponse {
  picks?: { id?: string; reason?: string }[];
}

/**
 * LLM 语义精选。
 *
 * 返回 null 表示"这条路走不通"(未配置 Key / 调用失败 / 一个有效 id 都没返回)，
 * 由调用方退回规则排序 —— 不能让精选失败变成没有推荐。
 *
 * ⚠️ 返回值必须经过 id 校验: 只保留确实出现在 candidates 里的 id。
 * 模型偶尔会返回候选表里没有的 id (或把 id 抄错)，那正是幻觉的形态，
 * 在这里丢掉它，而不是让一个不存在的商品流到前端。
 */
export async function llmSelectProducts(
  candidates: Product[],
  intent: UserIntent,
  acc?: LlmUsageAccumulator
): Promise<Product[] | null> {
  if (!isDeepSeekConfigured() || candidates.length === 0) return null;

  const need =
    intent.scenario === 'gift'
      ? `用户是在挑礼物，优先考虑体面、包装、口碑，而不是单纯便宜。`
      : `用户是在比价选 3C，优先考虑性能/价格匹配度。`;

  const prompt = [
    `用户需求: ${intent.rawInput}`,
    `已解析: 场景=${intent.scenario}${intent.category ? ` | 品类=${intent.category}` : ''}` +
      `${intent.recipient ? ` | 对象=${intent.recipient}` : ''}` +
      `${intent.budget ? ` | 预算=¥${intent.budget.min}-${intent.budget.max}` : ''}`,
    need,
    '',
    `候选商品 (每行: id | 名称 | 品牌 | 类目 | 价格):`,
    toCompactTable(candidates),
    '',
    `请从中挑出最符合用户需求的 ${Math.min(MAX_PICKS, candidates.length)} 个商品，从最合适到次之排序。`,
    `硬性要求:`,
    `1. 只能选候选表里出现过的 id，一个字都不能改；`,
    `2. 不要编造候选表以外的商品；`,
    `3. 候选表里确实没有合适的，就少选几个，不要凑数；`,
    `4. reason 用一句中文说明为什么选它，20 字以内。`,
    `返回 JSON: {"picks":[{"id":"...","reason":"..."}]}`,
  ].join('\n');

  try {
    const data = await deepseekJson<LlmSelectResponse>(
      [
        {
          role: 'system',
          content:
            '你是资深电商导购，擅长从候选商品里为用户挑出最合适的几件。' +
            '你只能从给定候选表中选择，绝不编造商品。只输出 JSON。',
        },
        { role: 'user', content: prompt },
      ],
      { temperature: 0.2 },
      acc
    );

    const raw = Array.isArray(data?.picks) ? data.picks : [];
    const byId = new Map(candidates.map((p) => [p.id, p]));

    const picked: Product[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      const id = typeof item?.id === 'string' ? item.id.trim() : '';
      const product = byId.get(id);
      // 校验: id 必须真的在候选集里。编造的 id 在这里被丢掉。
      if (!product || seen.has(id)) continue;
      seen.add(id);
      picked.push(product);
      if (picked.length >= MAX_PICKS) break;
    }

    if (picked.length === 0) {
      console.warn('[LLMSelect] 未返回有效 id (可能全是编造的)，退回规则排序');
      return null;
    }
    return picked;
  } catch (error) {
    console.warn('[LLMSelect] 语义精选失败，退回规则排序:', error);
    return null;
  }
}
