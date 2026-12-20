// ============================================================
// 核心类型定义 - 电商智能导购Agent
// ============================================================

/** 商品评分维度 (0-10分) */
export interface DimensionScores {
  aesthetics: number;    // 颜值/外观
  reputation: number;    // 口碑/评价
  practicality: number;  // 实用性
  performance: number;   // 性能
  brandValue: number;    // 品牌价值
  afterSales: number;    // 售后服务
}

/** 商品实体 */
export interface Product {
  id: string;
  name: string;
  brand: string;
  category: ProductCategory;
  subCategory: string;
  price: number;
  originalPrice: number;
  image: string;
  tags: string[];
  specs: Record<string, string>;
  rating: number;         // 0-5 用户评分
  salesCount: number;     // 销量
  scores: DimensionScores;
  description: string;
  /** 真实商品跳转链接 (京东联盟推广链接; Mock 数据无此字段) */
  jdUrl?: string;
  /**
   * 领券链接原值 (来自京东搜索接口 couponInfo.couponList[].link)。
   * 转"二合一"推广链接时必须原样透传，不可 encode/decode。
   */
  couponUrl?: string;
  /** 来源平台 (mock / jd / taobao) */
  source?: string;
}

/** 商品品类 */
export type ProductCategory =
  | 'beauty'       // 美妆
  | 'digital'      // 数码
  | 'clothing'     // 服饰
  | 'food'         // 食品
  | 'laptop'       // 笔记本
  | 'phone'        // 手机
  | 'accessory'    // 配件
  | 'home'         // 家居
  /**
   * 未归类的兜底桶。
   *
   * 存在的意义是**拒绝乱归类**：京东一级类目有 44 个（图书、文教文化用品、
   * 运动户外、汽车用品、二手商品…），8 个粗桶装不下。以前兜底是 'digital'，
   * 结果 604 条"数码"里只有 10 条真是数码 —— 马桶、牙刷、燕窝、牙膏全在里面，
   * 用户问"推荐个数码产品"会拿到马桶盖掀开器。
   *
   * 单列一桶后这些商品不会被任何品类查询召回，是诚实的"暂时不支持"，
   * 而不是伪装成数码产品。要支持它们应新增桶 + 意图侧映射，而不是复用旧桶。
   */
  | 'other';

/** 导购场景 */
export type Scenario = 'gift' | '3c' | 'unknown';

/** 预算区间 */
export interface BudgetRange {
  min: number;
  max: number;
  label: string;
}

/** 用户意图结构化对象 */
export interface UserIntent {
  scenario: Scenario;
  budget?: BudgetRange;
  recipient?: string;       // 赠送对象
  recipientAge?: string;    // 年龄段
  category?: string;        // 品类偏好
  keywords: string[];
  /**
   * 用户点名的具体商品 (如"口红""吹风机""空气净化器")。
   *
   * 有值 = **精确查询**: 只按商品名检索，库里没有就如实说没有，
   *        绝不拿同类商品或热销榜替补。
   * 无值 = **模糊查询**: 用户在描述场景/人群/品类("送女友礼物")，
   *        按语境推荐即可，不存在"没有"这种结果。
   *
   * 由 LLM 判定并给出词本身；未配置 LLM 时回退到 lib/product-terms.ts 的词表扫描。
   */
  productTerm?: string;
  confidence: number;       // 0-100 置信度
  missingFields: string[];  // 待追问的缺失字段
  rawInput: string;
  clarificationHistory: ClarificationQA[];
}

/** 追问问答对 */
export interface ClarificationQA {
  question: string;
  answer: string;
  field: string;
}

/** 意图识别结果 */
export interface IntentResult {
  intent: UserIntent;
  nextAction: 'cot' | 'clarify' | 'fallback';
  followUpQuestion?: string;
  followUpOptions?: string[];
  reasoningLog: string[];
}

/** 排序权重明细 */
export interface WeightBreakdown {
  dimension: string;
  weight: number;
  score: number;
  weightedScore: number;
}

/** 推荐理由 */
export interface Reason {
  type: 'summary' | 'comparison' | 'avoidance';
  emoji: string;
  text: string;
}

/** 商品推荐结果 */
export interface ProductRecommendation {
  product: Product;
  rank: number;
  totalScore: number;
  weightBreakdown: WeightBreakdown[];
  reasons: Reason[];
}

/** CoT推理结果 */
export interface CoTResult {
  recommendations: ProductRecommendation[];
  confidence: number;
  reasoningTrace: CoTStep[];
  fallbackTriggered: boolean;
  /**
   * 用户的精确商品词在商品库里没有对应商品。
   * 有值时 recommendations 必为空 —— 上层应当如实告知"没有找到"，
   * 而不是用同类商品或热销榜填充(见 cot-engine 的 PRODUCT_TERMS)。
   */
  notFound?: { term: string };
}

/** CoT推理步骤 */
export interface CoTStep {
  step: number;
  name: string;
  description: string;
  details: string;
  duration: number; // ms
}

/** 对话消息类型 */
export type MessageType = 'welcome' | 'user' | 'bot' | 'system';

/** 对话消息 */
export interface ChatMessage {
  id: string;
  type: MessageType;
  content: string;
  timestamp: number;
  // Bot消息可能携带的富内容
  payload?: {
    recommendations?: ProductRecommendation[];
    fallbackProducts?: ProductRecommendation[];
    quickActions?: QuickAction[];
    cotTrace?: CoTStep[];
    isFallback?: boolean;
    confidence?: number;
  };
}

/** 快捷操作按钮 */
export interface QuickAction {
  id: string;
  label: string;
  icon: string;
  scenario?: Scenario;
}

/** 会话状态 */
export interface SessionState {
  sessionId: string;
  intent?: UserIntent;
  currentStep: 'welcome' | 'clarifying' | 'cot' | 'result' | 'fallback';
  clarificationRound: number;
  maxClarificationRounds: number;
}

/** API 请求 */
export interface ChatRequest {
  message: string;
  sessionId?: string;
  session?: SessionState;
}

/** API 响应 */
export interface ChatResponse {
  type: 'question' | 'result' | 'fallback' | 'welcome';
  message: string;
  payload?: ChatMessage['payload'];
  session: SessionState;
  tokenUsage?: TokenUsage;
}

/** Token消耗统计 */
export interface TokenUsage {
  intentRecognition: number;
  cotReasoning: number;
  reasonGeneration: number;
  total: number;
  templateSaved: number;
}

/** 评估测试用例 */
export interface TestCase {
  id: string;
  input: string;
  scenario: Scenario;
  expectedCategory: string;
  expectedBudgetRange?: BudgetRange;
}

/** 评估结果 */
export interface EvalResult {
  testCase: TestCase;
  recommendations: ProductRecommendation[];
  isRelevant: boolean;
  confidence: number;
}

/** 混淆矩阵 */
export interface ConfusionMatrix {
  truePositive: number;
  falsePositive: number;
  trueNegative: number;
  falseNegative: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
}
