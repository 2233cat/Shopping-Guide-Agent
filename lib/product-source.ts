// ============================================================
// 商品数据源抽象层
// 支持: Mock数据 / 淘宝客API / 京东联盟API / 自定义API
// ============================================================

import { Product, ProductCategory, DimensionScores } from './types';
import { queryProducts, getHotProducts, productDB, filterProducts, sortProductList, matchesKeyword } from './product-db';
import { callJDApi, isJDPermissionError, JDUnionError, JDApiConfig, JDRawGoods } from './jd-api';
import { readFileSync } from 'fs';
import { join } from 'path';

/** 商品查询参数 */
export interface ProductQuery {
  keyword?: string;
  categories?: string[];
  tags?: string[];
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  pageSize?: number;
  sortBy?: 'sales' | 'price_asc' | 'price_desc' | 'rating' | 'relevance';
}

/** 商品查询结果 */
export interface ProductQueryResult {
  products: Product[];
  total: number;
  source: 'mock' | 'taobao' | 'jd' | 'custom';
  cachedAt?: number;
}

/** 商品数据源接口 */
export interface ProductDataSource {
  name: string;
  /** 按条件搜索商品 */
  search(query: ProductQuery): Promise<ProductQueryResult>;
  /** 获取热门商品 */
  getHotProducts(category?: string, limit?: number): Promise<Product[]>;
  /** 按ID获取商品详情 */
  getById(id: string): Promise<Product | null>;
  /** 检查数据源是否可用 */
  isAvailable(): Promise<boolean>;
  /**
   * 数据源当前**全部可检索商品** (已见过的，不保证完整)。
   *
   * 给"粗召回 + LLM 精选"用: 精选要把候选表整个交给 LLM，就不该先经过
   * search 的过滤 —— 过滤正是之前把正确商品枪毙掉的环节。
   * 实时接口没有静态库存，返回"到目前为止抓到过的"商品即可 (见 JDProductSource)。
   */
  catalog(): Product[];
}

/**
 * 通用过滤 + 排序，直接复用 product-db 里的实现 ——
 * Mock 数据与采集来的真实数据走同一套召回规则，换数据源不会让排序表现"看起来变了"。
 */
function filterAndSort(products: Product[], query: ProductQuery): Product[] {
  return sortProductList(filterProducts(products, query), query.sortBy);
}

/**
 * 汇总"真正贡献了商品的子源"。
 * 只取第一个是因为 ProductQueryResult.source 是单值标签，
 * 逐条商品的来源在 Product.source 上更准。
 */
function pickSource(contributors: Set<string>): ProductQueryResult['source'] {
  for (const name of ['jd', 'taobao', 'custom', 'mock'] as const) {
    if (contributors.has(name)) return name;
  }
  return 'mock';
}

/**
 * 真实商品少于这个数，兜底源(Mock)才并进候选表。
 * 与粗召回的候选上限同量级 —— 真实商品够挑满一张候选表，就没必要掺 Mock。
 */
const CATALOG_REAL_MIN = 80;

// ============================================================
// Mock数据源 (内置24条商品, 始终可用)
// ============================================================
export class MockProductSource implements ProductDataSource {
  name = 'mock';

  async search(query: ProductQuery): Promise<ProductQueryResult> {
    const products = filterAndSort(productDB, query);
    const limit = query.pageSize || 20;
    return {
      products: products.slice(0, limit),
      total: products.length,
      source: 'mock',
    };
  }

  async getHotProducts(category?: string, limit = 5): Promise<Product[]> {
    return getHotProducts(category, limit);
  }

  async getById(id: string): Promise<Product | null> {
    return productDB.find((p) => p.id === id) || null;
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }

  catalog(): Product[] {
    return productDB;
  }
}

/**
 * 读取 npm run harvest 生成的本地数据集。
 *
 * 用运行时 readFileSync 而非 `import ... from './data/jd-products.json'`:
 *   - 数据集是可选的 —— 没跑过 harvest 时应当静默降级，而不是让整个项目编译失败
 *     (静态 import 在文件不存在时会直接报 TS2732，采集脚本自己都跑不起来)
 *   - 3.3MB 数据没必要打进构建产物
 * 读取失败一律返回空数组，由调用方决定降级。
 */
function loadJDDataset(): Product[] {
  try {
    const file = join(process.cwd(), 'lib', 'data', 'jd-products.json');
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(parsed?.products) ? (parsed.products as Product[]) : [];
  } catch {
    return [];
  }
}

// ============================================================
// 本地真实数据集 (由 npm run harvest 采集的京东商品)
//
// 数据来自京东联盟官方接口 (jingfen.query)，不是爬虫 ——
// 京东对 item/search/club 页面有硬反爬 (club.jd.com 直接 444 Forbidden)。
// 落成本地 JSON 的好处: 运行时零外网依赖、类目覆盖比单次实时查询广得多
// (实时单次召回里 laptop 只有个位数，本地数据集有 30 条)。
// ============================================================
export class FixtureProductSource implements ProductDataSource {
  name = 'jd-fixture';
  private products: Product[];

  constructor(products?: Product[]) {
    this.products = products ?? loadJDDataset();
  }

  async search(query: ProductQuery): Promise<ProductQueryResult> {
    const products = filterAndSort(this.products, query);
    const limit = query.pageSize || 20;
    return {
      products: products.slice(0, limit),
      total: products.length,
      source: 'jd',
    };
  }

  async getHotProducts(category?: string, limit = 5): Promise<Product[]> {
    let pool = this.products;
    // 与 Mock 数据源保持一致的场景筛选口径
    if (category === 'gift') {
      pool = pool.filter((p) => ['beauty', 'clothing', 'food', 'digital'].includes(p.category));
    } else if (category === '3c') {
      pool = pool.filter((p) => ['laptop', 'phone', 'digital'].includes(p.category));
    } else if (category) {
      pool = pool.filter((p) => p.category === category);
    }
    return sortProductList(pool, 'sales').slice(0, limit);
  }

  /** 本地数据集按 id 直接命中，绕开 403 的 promotiongoodsinfo 详情接口 */
  async getById(id: string): Promise<Product | null> {
    return this.products.find((p) => p.id === id) || null;
  }

  async isAvailable(): Promise<boolean> {
    return this.products.length > 0;
  }

  catalog(): Product[] {
    return this.products;
  }

  /** 数据集规模，用于启动日志 */
  get size(): number {
    return this.products.length;
  }
}

// ============================================================
// 聚合数据源: 依次查询子源并合并去重
//
// 任一子源失败不影响其他子源 (京粉偶发限流时仍能出结果)。
// fallback 不是"完全为空才用"，而是**候选不足时补齐** ——
// 真实数据集里 laptop 只剩 1 条、phone 6 条，
// 只返回 1 个候选 CoT 根本没有排序空间，这样兜底才有意义。
// ============================================================
export class AggregateProductSource implements ProductDataSource {
  name = 'aggregate';

  constructor(
    private sources: ProductDataSource[],
    private fallback?: ProductDataSource,
    /** 少于这个候选数就用 fallback 补齐 (保证 CoT 有得排序) */
    private minResults = 5
  ) {}

  async search(query: ProductQuery): Promise<ProductQueryResult> {
    const seen = new Map<string, Product>();
    const contributors = new Set<string>();

    for (const src of this.sources) {
      try {
        const result = await src.search(query);
        for (const p of result.products) {
          // 精确查询的关键词要**在聚合层复核一遍**，不能信子源。
          // 京东京粉频道流(通过 `keyword` 参数)是静默忽略关键词的，
          // 你搜"口红"它照样返回运营位上的零食/马桶 —— 不拦下来就会
          // 把真正的口红挤出 pageSize 名额，用户看到的全是无关商品。
          if (query.keyword && !matchesKeyword(p, query.keyword)) continue;
          if (seen.has(p.id)) continue;
          seen.set(p.id, p);
          contributors.add(result.source);
        }
      } catch (error) {
        console.warn(`[ProductSource] ${src.name} 查询失败，跳过:`, error);
      }
    }

    // 候选不足时补齐 (真实数据优先占位，Mock 只补差额)。
    //
    // **精确查询不走补齐**: 用户点名要"口红"时只返回口红，命中 0 条就返回空。
    // 补齐的逻辑是"同品类凑数"，在精确查询里就是拿面膜冒充口红 ——
    // 上层会据 total===0 如实告知"没有找到"，而不是给一堆不相干的商品。
    if (!query.keyword && seen.size < this.minResults && this.fallback) {
      try {
        const extra = await this.fallback.search(query);
        for (const p of extra.products) {
          if (seen.has(p.id)) continue;
          seen.set(p.id, p);
          contributors.add(extra.source);
        }
      } catch (error) {
        console.warn('[ProductSource] 兜底数据源失败:', error);
      }
    }

    // 各子源已各自排过序，合并后要整体重排才有序可言
    const products = sortProductList([...seen.values()], query.sortBy)
      .slice(0, query.pageSize || 20);
    // source 取"真正贡献了商品的子源"，否则剔掉无关商品后标签还是错的
    return { products, total: products.length, source: pickSource(contributors) };
  }

  async getHotProducts(category?: string, limit = 5): Promise<Product[]> {
    const seen = new Map<string, Product>();
    for (const src of this.sources) {
      if (seen.size >= limit) break;
      try {
        for (const p of await src.getHotProducts(category, limit)) {
          if (!seen.has(p.id)) seen.set(p.id, p);
        }
      } catch (error) {
        console.warn(`[ProductSource] ${src.name} 热门商品失败，跳过:`, error);
      }
    }
    if (seen.size < limit && this.fallback) {
      try {
        for (const p of await this.fallback.getHotProducts(category, limit)) {
          if (!seen.has(p.id)) seen.set(p.id, p);
        }
      } catch (error) {
        console.warn('[ProductSource] 兜底热门商品失败:', error);
      }
    }
    return [...seen.values()].slice(0, limit);
  }

  async getById(id: string): Promise<Product | null> {
    for (const src of this.sources) {
      try {
        const product = await src.getById(id);
        if (product) return product;
      } catch {
        // 单个子源查不到就继续问下一个
      }
    }
    return this.fallback ? this.fallback.getById(id) : null;
  }

  async isAvailable(): Promise<boolean> {
    for (const src of this.sources) {
      if (await src.isAvailable()) return true;
    }
    return this.fallback ? this.fallback.isAvailable() : false;
  }

  /**
   * 合并所有子源的可检索商品，供粗召回使用。
   *
   * 兜底源(Mock)只在**真实商品不够挑**时才并进来。
   * Mock 是内置的演示数据(价格与链接都是编的)，和采来的真实商品混在一张
   * 候选表里会让 LLM 挑出"看起来对但根本买不到"的东西 ——
   * 这正是用户反馈的"有真实数据却不准"的一种形态。
   * 数据集充足时(1834 条)就不会走到这一支。
   */
  catalog(): Product[] {
    const seen = new Map<string, Product>();
    for (const src of this.sources) {
      for (const p of src.catalog()) if (!seen.has(p.id)) seen.set(p.id, p);
    }
    if (this.fallback && seen.size < CATALOG_REAL_MIN) {
      for (const p of this.fallback.catalog()) if (!seen.has(p.id)) seen.set(p.id, p);
    }
    return [...seen.values()];
  }
}

// ============================================================
// 淘宝客API适配器
// 使用淘宝联盟开放平台API: https://open.taobao.com/
// ============================================================
export class TaobaoProductSource implements ProductDataSource {
  name = 'taobao';
  private apiKey: string;
  private apiSecret: string;
  private endpoint: string;
  private cache: Map<string, { data: ProductQueryResult; time: number }> = new Map();
  private cacheTTL = 300000; // 5分钟缓存

  constructor(config: { apiKey: string; apiSecret: string; endpoint?: string }) {
    this.apiKey = config.apiKey;
    this.apiSecret = config.apiSecret;
    this.endpoint = config.endpoint || 'https://eco.taobao.com/router/rest';
  }

  async isAvailable(): Promise<boolean> {
    if (!this.apiKey || !this.apiSecret) return false;
    try {
      const resp = await this.callApi('taobao.time.get', {});
      return resp?.code === 0 || resp?.error_response === undefined;
    } catch {
      return false;
    }
  }

  /** 累积历史查询结果 —— 淘宝同样没有静态库存 */
  catalog(): Product[] {
    const seen = new Map<string, Product>();
    for (const { data } of this.cache.values()) {
      for (const p of data.products) if (!seen.has(p.id)) seen.set(p.id, p);
    }
    return [...seen.values()];
  }

  async search(query: ProductQuery): Promise<ProductQueryResult> {
    const cacheKey = JSON.stringify(query);

    // 检查缓存
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.time < this.cacheTTL) {
      return { ...cached.data, cachedAt: cached.time };
    }

    // 构建淘宝客搜索参数
    const params: Record<string, string> = {
      method: 'taobao.tbk.dg.material.optional',
      adzone_id: process.env.TAOBAO_ADZONE_ID || '',
      page_size: String(query.pageSize || 20),
      page_no: '1',
      sort: this.mapSort(query.sortBy),
    };

    if (query.keyword) params.q = query.keyword;
    if (query.minPrice) params.start_price = String(query.minPrice);
    if (query.maxPrice) params.end_price = String(query.maxPrice);
    if (query.categories?.length) params.cat = query.categories[0];

    try {
      const data = await this.callApi('taobao.tbk.dg.material.optional', params);
      const products = this.transformTaobaoItems(data?.result_list?.map_data || []);
      const result: ProductQueryResult = { products, total: products.length, source: 'taobao' };

      // 缓存
      this.cache.set(cacheKey, { data: result, time: Date.now() });
      return result;
    } catch (error) {
      console.warn('[TaobaoAPI] Search failed, falling back to mock:', error);
      return new MockProductSource().search(query);
    }
  }

  async getHotProducts(category?: string, limit = 5): Promise<Product[]> {
    const result = await this.search({
      sortBy: 'sales',
      pageSize: limit,
      categories: category ? [category] : undefined,
    });
    return result.products;
  }

  async getById(id: string): Promise<Product | null> {
    try {
      const params = {
        method: 'taobao.tbk.item.info.get',
        num_iids: id,
      };
      const data = await this.callApi('taobao.tbk.item.info.get', params);
      const items = this.transformTaobaoItems(data?.results?.n_tbk_item || []);
      return items[0] || null;
    } catch {
      return null;
    }
  }

  // ---------- 私有方法 ----------

  /** 调用淘宝API (需实现签名逻辑) */
  private async callApi(method: string, params: Record<string, string>): Promise<any> {
    const allParams: Record<string, string> = {
      ...params,
      method,
      app_key: this.apiKey,
      format: 'json',
      v: '2.0',
      sign_method: 'md5',
      timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, '+08:00'),
    };

    // 生成签名 (简化版，生产环境需完整实现)
    allParams.sign = this.generateSign(allParams);

    const formBody = Object.entries(allParams)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody,
    });

    return response.json();
  }

  /** 生成API签名 (淘宝MD5签名算法) */
  private generateSign(params: Record<string, string>): string {
    // 按key排序
    const sorted = Object.keys(params).sort();
    // 拼接字符串
    const baseString = this.apiSecret + sorted.map((k) => `${k}${params[k]}`).join('') + this.apiSecret;
    // MD5 (简化版，实际需引入crypto模块)
    return this.simpleMD5(baseString);
  }

  /** 简易MD5 (Node.js生产环境应使用crypto.createHash) */
  private simpleMD5(input: string): string {
    // 生产环境替换为:
    // import crypto from 'crypto';
    // return crypto.createHash('md5').update(input, 'utf8').digest('hex').toUpperCase();
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
      const char = input.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return Math.abs(hash).toString(16).padStart(32, '0').toUpperCase();
  }

  /** 映射排序方式 */
  private mapSort(sortBy?: string): string {
    switch (sortBy) {
      case 'sales': return 'total_sales_des';
      case 'price_asc': return 'price_asc';
      case 'price_desc': return 'price_des';
      case 'rating': return 'tk_rate_des';
      default: return 'total_sales_des';
    }
  }

  /** 将淘宝商品转换为Product类型 */
  private transformTaobaoItems(items: any[]): Product[] {
    return items.map((item: any, index: number) => ({
      id: `tb_${item.item_id || item.num_iid || index}`,
      name: item.title?.substring(0, 50) || '未知商品',
      brand: item.brand_name || '未知品牌',
      category: this.mapCategory(item.category_name || item.cat_name || ''),
      subCategory: item.category_name || '',
      price: parseFloat(item.zk_final_price || item.reserve_price || '0'),
      originalPrice: parseFloat(item.reserve_price || item.zk_final_price || '0'),
      image: item.pict_url || item.white_image || '📦',
      tags: this.extractTags(item.title || ''),
      specs: this.parseSpecs(item),
      rating: parseFloat(item.tk_rate || '4.5'),
      salesCount: parseInt(item.volume || item.biz30day || '0'),
      scores: this.estimateScores(item),
      description: (item.item_description || item.title || '').substring(0, 80),
    }));
  }

  /** 映射品类 */
  private mapCategory(catName: string): ProductCategory {
    const map: Record<string, ProductCategory> = {
      '美妆': 'beauty', '护肤': 'beauty', '彩妆': 'beauty', '香水': 'beauty',
      '数码': 'digital', '手机': 'phone', '电脑': 'laptop', '笔记本': 'laptop',
      '服饰': 'clothing', '女装': 'clothing', '男装': 'clothing',
      '食品': 'food', '零食': 'food',
      '家居': 'home', '家电': 'home',
    };
    for (const [key, val] of Object.entries(map)) {
      if (catName.includes(key)) return val;
    }
    return 'digital';
  }

  /** 从标题提取标签 */
  private extractTags(title: string): string[] {
    const tagPool = ['送礼', '实用', '高颜值', '性价比', '旗舰', '新款',
      '好评', '爆款', '学生', '便携', '游戏', '办公', '高清', '大屏', '轻薄'];
    return tagPool.filter((t) => title.includes(t));
  }

  /** 解析规格参数 */
  private parseSpecs(item: any): Record<string, string> {
    const specs: Record<string, string> = {};
    if (item.brand_name) specs['品牌'] = item.brand_name;
    if (item.category_name) specs['品类'] = item.category_name;
    return specs;
  }

  /** 根据淘宝数据估算评分维度 */
  private estimateScores(item: any) {
    const rate = parseFloat(item.tk_rate || '4.5');
    const sales = parseInt(item.volume || '0');
    const salesScore = Math.min(10, sales / 10000);
    return {
      aesthetics: Math.min(10, rate + 1),
      reputation: rate,
      practicality: Math.min(10, rate + 0.5),
      performance: Math.min(10, rate),
      brandValue: Math.min(10, salesScore),
      afterSales: Math.min(10, rate - 0.5),
    };
  }
}

// ============================================================
// 京东联盟API适配器
// 使用京东联盟开放平台: https://union.jd.com/
// ============================================================
/** 粗品类桶 → 京东关键词 (无细粒度标签时的兜底搜索词) */
const JD_CATEGORY_KEYWORD: Record<string, string> = {
  laptop: '笔记本电脑',
  phone: '手机',
  beauty: '护肤品',
  digital: '数码',
  clothing: '服饰',
  food: '食品',
  home: '家居',
  accessory: '数码配件',
};

/** 可作为京东搜索词的细粒度标签 (排除"女友/送礼/实用"这类场景词) */
const JD_SEARCHABLE_TAGS = [
  '游戏本', '轻薄本', '笔记本', '手机', '平板', '耳机', '相机', '音箱',
  '香水', '口红', '面霜', '精华', '面膜', '彩妆', '护肤品', '洁面',
  '围巾', '卫衣', '包包', '羊绒', '坚果', '巧克力', '礼盒',
  '吸尘器', '家电',
];

/**
 * 型号/规格词 (RTX4060、i9、M3、A17 等) 同样适合做搜索词。
 * 这类词不写死在清单里，否则每出一代新品都要改代码。
 * 注意不会误伤 "500" 这种纯数字预算词 —— 必须字母数字混合才匹配。
 */
const JD_MODEL_TOKEN = /^(?:[A-Za-z]{1,6}\d{1,4}|\d{2,4}[A-Za-z]{1,3})$/;

/**
 * 默认京粉精选频道 (2026-09-15 实测本应用有数据的频道)。
 * 京粉是"频道制"的频道流，不支持关键词/类目检索 ——
 * 因此策略是：多频道抓成一个商品池，再在本地按品类/标签/价格筛选。
 */

/** 数值区间裁剪 */
function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * 接口可用性熔断器。
 *
 * 未开通权限的接口会持续返回 403，熔断避免每个请求都白跑一趟京东。
 * 但接口权限是可以在联盟后台随时开通的，所以熔断带冷却时间 ——
 * 到期后自动重试，申请批下来后无需重启服务即可生效。
 */
export class CircuitBreaker {
  private disabledAt: number | null = null;
  private probed = false;

  constructor(private cooldownMs = 30 * 60 * 1000) {}

  /** 是否应该发起请求 (已熔断且未过冷却期时为 false) */
  canTry(): boolean {
    if (this.disabledAt === null) return true;
    return Date.now() - this.disabledAt >= this.cooldownMs;
  }

  /** 是否已经探过 (用来保证告警只打一次，不刷屏) */
  get probedBefore(): boolean {
    return this.probed;
  }

  markAvailable(): void {
    this.disabledAt = null;
    this.probed = true;
  }

  markUnavailable(): void {
    this.disabledAt = Date.now();
    this.probed = true;
  }
}

export class JDProductSource implements ProductDataSource {
  name = 'jd';
  private appKey: string;
  private appSecret: string;
  private endpoint: string;
  /** 京粉精选频道 ID (无关键词场景如"热门推荐"使用) */
  private eliteId: number;
  /** 推广位 ID (转链接口 siteId，未配置时转链会失败并回退) */
  private siteId: string;
  private cache: Map<string, { data: ProductQueryResult; time: number }> = new Map();
  private cacheTTL = 300000; // 查询结果缓存 5 分钟

  /**
   * 关键词搜索接口 (jd.union.open.goods.query)。
   * 该接口需单独申请权限，未开通时返回 403「无访问权限」，
   * 熔断后自动降级到京粉/Mock，页面不报错。
   */
  private keywordSearch = new CircuitBreaker();

  /** 商品详情接口 (promotiongoodsinfo)，理由同上 */
  private skuDetail = new CircuitBreaker();

  /**
   * 转链接口 (promotion.common.get)。
   * 接口本身已开通，但推广位类型不匹配时返回 2001701，
   * 熔断后商品卡片直接跳京东原页面。
   */
  private promotion = new CircuitBreaker();

  constructor(config: {
    appKey: string;
    appSecret: string;
    endpoint?: string;
    eliteId?: number;
    siteId?: string;
  }) {
    this.appKey = config.appKey;
    this.appSecret = config.appSecret;
    this.endpoint = config.endpoint || 'https://router.jd.com/api';
    this.eliteId = config.eliteId ?? 1;
    this.siteId = config.siteId || process.env.JD_SITE_ID || '';
  }

  private get config(): JDApiConfig {
    return { appKey: this.appKey, appSecret: this.appSecret, endpoint: this.endpoint };
  }

  /** 真实可用性检查: 用京粉精选拉 1 条，验证 Key/签名/额度是否正常 */
  async isAvailable(): Promise<boolean> {
    if (!this.appKey || !this.appSecret) return false;
    try {
      const items = await callJDApi(
        'jd.union.open.goods.jingfen.query',
        { goodsReq: { eliteId: this.eliteId, pageIndex: 1, pageSize: 1 } },
        this.config
      );
      return Array.isArray(items);
    } catch (error) {
      console.warn('[JD API] 可用性检查失败:', error);
      return false;
    }
  }

  /**
   * 累积历史查询结果的并集。
   *
   * 京粉是频道流，没有"全量库存"可枚举，但每次 search 抓到的商品都会留在
   * cache 里 —— 随着会话进行，这个池子会越攒越宽，粗召回的候选质量也随之提升。
   */
  catalog(): Product[] {
    const seen = new Map<string, Product>();
    for (const { data } of this.cache.values()) {
      for (const p of data.products) if (!seen.has(p.id)) seen.set(p.id, p);
    }
    return [...seen.values()];
  }

  async search(query: ProductQuery): Promise<ProductQueryResult> {
    if (!this.appKey || !this.appSecret) {
      return new MockProductSource().search(query);
    }

    const cacheKey = JSON.stringify(query);
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.time < this.cacheTTL) {
      return { ...cached.data, cachedAt: cached.time };
    }

    try {
      const keyword = this.buildKeyword(query);
      const pageSize = query.pageSize || 20;

      // 通道 A: 关键词商品查询 (需申请权限)。未开通或无结果时继续走通道 B，
      // 而不是直接返回空 —— 否则权限申请通过前首次请求会拿到空结果
      let items: JDRawGoods[] = [];
      if (keyword && this.keywordSearch.canTry()) {
        items = await this.searchByKeyword(keyword, query, pageSize);
      }

      // 通道 B: 京粉精选频道 (无关键词场景如"热门推荐"的唯一通道)
      if (items.length === 0) {
        // 不传 sortName/sort: 实盘验证过，带上这两个字段京粉会返回网关错误 67
        // (只传 eliteId/pageIndex/pageSize 稳定成功)。
        // 京粉频道本身就是运营精选排序，排序交给下游 CoT 引擎的加权打分更可控。
        items = await callJDApi(
          'jd.union.open.goods.jingfen.query',
          {
            goodsReq: {
              eliteId: this.eliteId,
              pageIndex: 1,
              pageSize,
            },
          },
          this.config
        );
      }

      let products = this.transformJDItems(items);

      // 类目过滤: 命中就只留命中的；一个都没命中说明该数据源确实没有对口商品，
      // 返回空交给 CoT 引擎降级，而不是拿零食去凑笔记本的需求
      if (query.categories?.length) {
        products = products.filter((p) => query.categories!.includes(p.category));
      }

      // 转链: 把 materialUrl 换成带券的二合一推广链接。
      // 转链失败(未配置推广位/推广位类型不支持)时保持原链接，商品仍可正常跳转。
      products = await this.attachPromotionLinks(products);

      const result: ProductQueryResult = { products, total: products.length, source: 'jd' };
      this.cache.set(cacheKey, { data: result, time: Date.now() });
      return result;
    } catch (error) {
      console.warn('[JD API] 搜索失败，回退到 Mock:', error);
      return new MockProductSource().search(query);
    }
  }

  async getHotProducts(category?: string, limit = 5): Promise<Product[]> {
    // 京粉精选频道不需要关键词，是当前唯一已开通的商品接口
    const result = await this.search({ sortBy: 'sales', pageSize: limit });

    if (result.source === 'jd' && result.products.length > 0) {
      // 与 Mock 数据源保持一致: 按场景挑品类
      const pool = result.products;
      if (category === 'gift') {
        const m = pool.filter((p) => ['beauty', 'clothing', 'food', 'digital'].includes(p.category));
        if (m.length) return m.slice(0, limit);
      } else if (category === '3c') {
        const m = pool.filter((p) => ['laptop', 'phone', 'digital'].includes(p.category));
        if (m.length) return m.slice(0, limit);
      }
      return pool.slice(0, limit);
    }

    // 京粉不可用时退回 Mock 热门
    return new MockProductSource().getHotProducts(category, limit);
  }

  async getById(id: string): Promise<Product | null> {
    // 本应用未开通 jd.union.open.goods.promotiongoodsinfo.query 权限 (403)，
    // 直接返回 null，由调用方决定降级策略
    if (!this.skuDetail.canTry()) return null;
    try {
      const skuId = id.replace(/^jd_/, '');
      const items = await callJDApi(
        'jd.union.open.goods.promotiongoodsinfo.query',
        { skuIds: skuId },
        this.config
      );
      this.skuDetail.markAvailable();
      const products = this.transformJDItems(items);
      return products[0] || null;
    } catch (error) {
      if (isJDPermissionError(error)) {
        if (!this.skuDetail.probedBefore) {
          console.warn('[JD API] 未开通「商品详情」(jd.union.open.goods.promotiongoodsinfo.query) 权限');
        }
        this.skuDetail.markUnavailable();
        return null;
      }
      console.warn('[JD API] 商品详情获取失败:', error);
      return null;
    }
  }

  /**
   * 关键词商品查询 (需开通 jd.union.open.goods.query 权限)。
   * 未开通时「熔断」并返回空数组，避免每次请求都白跑一趟 403。
   */
  private async searchByKeyword(
    keyword: string,
    query: ProductQuery,
    pageSize: number
  ): Promise<JDRawGoods[]> {
    try {
      const items = await callJDApi(
        'jd.union.open.goods.query',
        {
          goodsReq: {
            keyword,
            pageIndex: 1,
            pageSize,
            sortName: this.mapSortName(query.sortBy),
            sort: this.mapSortOrder(query.sortBy),
            // 京东价格参数只接受整数元
            ...(query.minPrice !== undefined ? { pricefrom: Math.floor(query.minPrice) } : {}),
            ...(query.maxPrice !== undefined ? { priceto: Math.ceil(query.maxPrice) } : {}),
          },
        },
        this.config
      );
      this.keywordSearch.markAvailable();
      return items;
    } catch (error) {
      if (isJDPermissionError(error)) {
        if (!this.keywordSearch.probedBefore) {
          console.warn(
            '[JD API] 未开通「关键词商品查询」(jd.union.open.goods.query) 权限，' +
            '关键词搜索暂不可用。申请入口: 京东联盟控制台 → 我的工具 → 应用管理 → 接口权限'
          );
        }
        this.keywordSearch.markUnavailable();
        return [];
      }
      throw error;
    }
  }

  /**
   * 生成推广(转链)链接 — jd.union.open.promotion.common.get
   *
   * ⚠️ 二合一推广链接 (券 + 商品):
   * 必须把搜索接口返回的 couponInfo.couponList[].link **原样**传进来，
   * 切勿对该链接做任何 encode / decode，否则转链校验会失败。
   * 因此这里不对 couponUrl 做任何加工，直接作为 JSON 字段值放入 param_json。
   */
  async getPromotionLink(
    materialId: string,
    couponUrl?: string,
    positionId?: number
  ): Promise<string | null> {
    if (!this.siteId) {
      if (!this.promotion.probedBefore) {
        console.warn('[JD API] 未配置 JD_SITE_ID (推广位ID)，无法转链');
      }
      this.promotion.markUnavailable();
      return null;
    }
    // 转链被拒后不再重试: 推广位类型与接口不匹配是配置问题，重试多少次都一样
    if (!this.promotion.canTry()) return null;

    try {
      const items = await callJDApi(
        'jd.union.open.promotion.common.get',
        {
          promotionCodeReq: {
            materialId,
            siteId: this.siteId,
            ...(positionId !== undefined ? { positionId } : {}),
            // 二合一转链: couponUrl 取搜索接口 link 字段的原值，原样透传
            ...(couponUrl ? { couponUrl } : {}),
          },
        },
        this.config
      );

      this.promotion.markAvailable();
      const first = items[0] as { clickURL?: string; shortURL?: string } | undefined;
      return first?.clickURL || first?.shortURL || null;
    } catch (error) {
      const code = error instanceof JDUnionError ? String(error.code) : '';
      if (code === '2001701') {
        // 推广位类型不支持 API 转链: 商品卡片退回跳原始页面，不影响其他功能
        if (!this.promotion.probedBefore) {
          console.warn(
            `[JD API] 推广位 ${this.siteId} 不支持接口转链 (2001701)。` +
            '请在京东联盟后台「推广位管理」新建一个网站类推广位，' +
            '或申请 jd.union.open.promotion.bysubunionid.get 权限后改用社交转链。' +
            '在此之前商品卡片直接跳京东原页面。'
          );
        }
        this.promotion.markUnavailable();
      } else {
        console.warn('[JD API] 转链失败:', error);
      }
      return null;
    }
  }

  /**
   * 为搜索结果批量转链 (保持顺序)。
   *
   * 并发上限 5: 京东联盟对单应用有 QPS 限制，一次搜索几十个商品全并发容易被限流。
   * 转链被拒后 promotionAllowed 会熔断，后续商品直接跳过，不产生额外请求。
   */
  private async attachPromotionLinks(products: Product[]): Promise<Product[]> {
    if (this.isPromotionDisabled()) return products;

    const result = [...products];
    const CONCURRENCY = 5;
    for (let i = 0; i < result.length; i += CONCURRENCY) {
      const batch = result.slice(i, i + CONCURRENCY);
      const links = await Promise.all(
        batch.map((p) =>
          p.jdUrl ? this.getPromotionLink(p.jdUrl, p.couponUrl) : Promise.resolve(null)
        )
      );
      links.forEach((link, j) => {
        if (link) result[i + j] = { ...result[i + j], jdUrl: link };
      });
      // 熔断后剩余商品不再尝试
      if (this.isPromotionDisabled()) break;
    }
    return result;
  }

  /** 转链是否已被判定为不可用 (用方法而非直接比字段，避免 await 之间被 TS 错误收窄) */
  private isPromotionDisabled(): boolean {
    return !this.promotion.canTry();
  }

  // ---------- 私有方法 ----------

  /**
   * 由品类 + 细粒度标签拼出京东搜索关键词
   * 优先用"游戏本/轻薄本/香水"这类真实商品词，避免用"女友/送礼"等场景词去搜
   */
  private buildKeyword(query: ProductQuery): string {
    if (query.keyword) return query.keyword;

    const searchable = (query.tags || []).filter(
      (t) => JD_SEARCHABLE_TAGS.includes(t) || JD_MODEL_TOKEN.test(t)
    );
    if (searchable.length > 0) return searchable.slice(0, 2).join(' ');

    for (const cat of query.categories || []) {
      const kw = JD_CATEGORY_KEYWORD[cat];
      if (kw) return kw;
    }
    return '';
  }

  /** 排序字段名 */
  private mapSortName(sortBy?: string): string {
    switch (sortBy) {
      case 'price_asc':
      case 'price_desc':
        return 'price';
      case 'rating':
        return 'goodComments';
      default:
        return 'inOrderCount30Days';
    }
  }

  /** 排序方向: 1=升序, 0=降序 */
  private mapSortOrder(sortBy?: string): number {
    return sortBy === 'price_asc' ? 1 : 0;
  }

  /** 提取京东类目名 (兼容 categoryInfo 嵌套与平铺两种返回结构) */
  private categoryNames(item: JDRawGoods): { cid1: string; cid2: string; cid3: string } {
    const info = item.categoryInfo || {};
    return {
      cid1: info.cid1Name || item.cid1Name || '',
      cid2: info.cid2Name || item.cid2Name || '',
      cid3: info.cid3Name || item.cid3Name || item.categoryName || '',
    };
  }

  /** 京东类目名 → 粗品类枚举 (驱动场景/权重逻辑的 8 个粗桶) */
  /**
   * 京东类目 → 粗桶。
   *
   * 三条必须守住的规则，否则桶里会灌满不相干的商品：
   *
   * 1. **以三级类目(cid3)为准，不要拼接 cid1+cid2+cid3 做子串匹配。**
   *    曾经的做法把"电脑、办公 > 外设产品 > 相片纸"因含"电脑"判成笔记本，
   *    把"电脑、办公 > 办公设备 > 标签打印设备"、"安防监控"、"考勤机"也一并拖进笔记本桶。
   *
   * 2. **配件/耗材判定要排在整机之前，且只在 3C 域内生效。**
   *    "手机通讯 > 手机配件 > 手机贴膜"含"手机"，不先拦就会判成手机；
   *    但"膜"若全局生效会误伤"面膜"(美妆)，所以用 cid1 圈定 3C 域。
   *
   * 3. **兜底必须是 'other'，绝不能是 'digital'。**
   *    旧代码 `return is3C ? 'accessory' : 'digital'` 让一切没匹配上的类目都掉进数码桶 ——
   *    实测 604 条"数码"里只有 10 条真是数码，其余是个人护理(牙刷/牙膏 112 条)、
   *    图书(103)、文教文化用品(95)、水饮冲调(65)、厨房卫浴(马桶 33)……
   *    用户问"推荐个数码产品"会拿到马桶盖掀开器。
   *    宁可承认"这个类目暂时不支持"，也不要假装它是数码。
   */
  private mapCategory(cat: { cid1: string; cid2: string; cid3: string }): ProductCategory {
    // cid3 最精确；京东只给 categoryName 时它落在 cid3，故以它为主
    const specific = cat.cid3 || cat.cid2 || cat.cid1 || '';
    const full = [cat.cid1, cat.cid2, cat.cid3].filter(Boolean).join(' ');

    // 话费/流量套餐不是实物商品，哪个桶都不该进
    if (/套餐|话费|流量充值/.test(specific)) return 'other';

    const is3C = /手机|电脑|数码|办公|外设/.test(full);

    // 1. 配件/耗材优先于整机 (限定在 3C 域内，否则"面膜"会被"膜"抓走)
    if (is3C &&
        /膜|壳|保护套|包|袋|线|充电|电源|支架|配件|耗材|墨盒|硒鼓|相纸|纸|散热|鼠标|键盘|垫|耳机|音箱|摄像头|插座|转换器|显示器|打印|存储|硬盘|路由器|办公设备|会议|考勤|安防|监控/.test(specific)) {
      return 'accessory';
    }

    // 2. 整机判定**不设 3C 域前置条件**:
    //    京东只给 categoryName 时 cid3 就是"游戏本""笔记本"这种词，
    //    它们本身不含"电脑"，套上 is3C 前置会整类漏判成 digital。
    if (/笔记本|游戏本|轻薄本|超极本|台式机|电脑整机|整机/.test(specific)) return 'laptop';
    if (/智能手机|二手手机|游戏手机|拍照手机|老人机/.test(specific) || specific === '手机') return 'phone';

    // 3. 3C 域里剩下的就地消化，别掉到非 3C 的规则去。
    //    默认是 'digital' 而不是 'accessory' —— 配件已经被规则 1 挑走了，
    //    走到这里的是智能手表/手环/录音笔/摄像机这类**设备**。
    //    (曾经默认 accessory，结果"数码"桶只剩 1 条，手表耳机全被埋进配件堆)
    if (is3C) return 'digital';

    // 4. 非 3C: 按**一级类目**定桶 (京东一级类目名实测 44 个，逐一对齐；表外的一律 other)
    const byCid1: [RegExp, ProductCategory][] = [
      [/食品|生鲜|粮油|调味|酒|水饮|冲调|滋补|营养保健|乳品|茶/, 'food'],
      [/家居|家装|建材|厨具|厨房卫浴|家庭清洁|纸品|床上用品|家具|家纺|居家布艺|灯饰|照明|生活日用|收纳|五金|工具|农资|园艺|工业品|宠物|玩具|乐器|母婴|电器|医疗保健|医药/, 'home'],
      [/美妆|护肤|个人护理|洗护|彩妆|香水/, 'beauty'],
      [/服饰|内衣|鞋靴|箱包|皮具|珠宝|首饰|钟表|腕表|奢侈品/, 'clothing'],
    ];
    for (const [re, val] of byCid1) {
      if (re.test(full)) return val;
    }

    // 图书 / 文教文化用品 / 运动户外 / 汽车用品 / 二手商品… 没有对应桶。
    // 落 'other' 意味着不会被任何品类查询召回 —— 这是刻意的：
    // 宁可召回不到，也不要把一本《三体》当成数码产品推给用户。
    return 'other';
  }

  /** 从类目 + 标题提取细粒度标签 (用于召回匹配) */
  private extractTags(item: JDRawGoods, cat: { cid1: string; cid2: string; cid3: string }): string[] {
    const tags: string[] = [];
    for (const name of [cat.cid2, cat.cid3]) {
      if (name && !tags.includes(name)) tags.push(name);
    }
    const title = item.skuName || '';
    const pool = ['游戏', '办公', '轻薄', '便携', '学生', '旗舰', '新款', '爆款',
      '送礼', '高颜值', '性价比', '高性能', '续航', '高清', '大屏', '礼盒',
      '护肤', '彩妆', '面霜', '精华', '面膜'];
    for (const t of pool) {
      if (title.includes(t) && !tags.includes(t)) tags.push(t);
    }
    return tags;
  }

  /**
   * 解析规格参数 (含类目信息，便于前端展示与排查)。
   *
   * 三级类目名都要留下 —— 采集是一次性的，但类目映射规则会迭代。
   * 存了原始类目名，改 mapCategory 后就能离线重算 category，
   * 不用重新跑一遍采集；缺了 cid2 就只能靠 cid1+cid3 猜。
   */
  private parseSpecs(item: JDRawGoods, cat: { cid1: string; cid2: string; cid3: string }): Record<string, string> {
    const specs: Record<string, string> = {};
    if (item.brandName) specs['品牌'] = item.brandName;
    if (cat.cid1) specs['一级类目'] = cat.cid1;
    if (cat.cid2) specs['二级类目'] = cat.cid2;
    if (cat.cid3 || cat.cid2) specs['类目'] = cat.cid3 || cat.cid2;
    return specs;
  }

  /** 从 imageInfo.imageList 中取第一张图 (兼容平铺字段) */
  private extractImage(item: JDRawGoods): string {
    const fromList = item.imageInfo?.imageList?.[0]?.url;
    const url = fromList || item.imageUrl || item.imgUrl || '';
    if (!url) return '📦';
    // 先补全协议，再统一图片尺寸规格 (两步必须都做，否则 // 开头的图不会被规整)
    const withProtocol = url.startsWith('//') ? `https:${url}` : url.replace(/^http:/, 'https:');
    return withProtocol.replace(/\/n\d+\//, '/n0/');
  }

  /** 真实到手价: 优先券后价 → 最低价 → 当前价 */
  private extractPrice(item: JDRawGoods): number {
    const info = item.priceInfo || {};
    const candidates = [info.lowestCouponPrice, info.lowestPrice, info.price, item.price];
    for (const c of candidates) {
      const v = typeof c === 'string' ? parseFloat(c) : c;
      if (typeof v === 'number' && !Number.isNaN(v) && v > 0) return v;
    }
    return 0;
  }

  /** 原价 (用于展示折扣): 取周期内最低价，未高于到手价时不展示 */
  private extractOriginalPrice(item: JDRawGoods, price: number): number {
    const lowest = item.priceInfo?.lowestPrice;
    const v = typeof lowest === 'string' ? parseFloat(lowest) : lowest;
    return typeof v === 'number' && !Number.isNaN(v) && v > price ? v : price;
  }

  /**
   * 估算六维评分
   *
   * 京东联盟只返回 好评率 / 评论数 / 引单量 / 是否自营，
   * 没有「颜值」「性能」这类主观维度，因此这里做的是**基于真实信号的代理估算**，
   * 而非真实测量值 —— 这一点在推荐理由里应被理解为"参考分"。
   *
   * 真实信号 → 维度的对应关系:
   *   goodCommentsShare(好评率) → 口碑
   *   comments(评论数)          → 口碑可信度 (样本量)
   *   inOrderCount30Days(销量)  → 实用性 / 品牌(市场验证程度)
   *   owner === 'g'(自营)       → 售后 / 品牌
   */
  private estimateScores(item: JDRawGoods): DimensionScores {
    const share = Number(item.goodCommentsShare) || 0;          // 0-100
    const comments = Number(item.comments) || 0;
    const sales = Number(item.inOrderCount30Days) || 0;
    const isSelfRun = item.owner === 'g';

    // 好评率 80%→6.0, 95%→9.0, 98%→9.6
    const reputationBase = share > 0 ? clamp((share - 80) / 20 * 4 + 6, 5, 10) : 7.5;
    // 销量/评论数用对数刻度，避免头部商品碾压长尾
    const salesScore = clamp(Math.log10(sales + 1) * 2.2, 0, 10);
    const commentScore = clamp(Math.log10(comments + 1) * 2.0, 0, 10);

    return {
      // 无外观数据: 用口碑 + 市场表现弱推断
      aesthetics: clamp(reputationBase * 0.7 + salesScore * 0.3, 5, 10),
      // 口碑综合好评率与样本量
      reputation: clamp(reputationBase * 0.75 + commentScore * 0.25, 5, 10),
      // 实用性: 销量代表"有多少人真的买了并接受它"
      practicality: clamp(salesScore * 0.5 + reputationBase * 0.5, 5, 10),
      // 无性能参数: 退化为口碑 (京东联盟接口不提供 CPU/内存等规格)
      performance: clamp(reputationBase, 5, 10),
      // 品牌: 自营 + 销量 + 口碑
      brandValue: clamp(salesScore * 0.4 + reputationBase * 0.3 + (isSelfRun ? 3 : 1.5), 5, 10),
      // 售后: 自营显著更好，再按口碑微调
      afterSales: clamp((isSelfRun ? 9 : 7) + (reputationBase - 8) * 0.3, 5, 10),
    };
  }

  /** 取最优优惠券，用于展示 (券面额 / 满减门槛) */
  private extractCoupon(item: JDRawGoods): { text: string; link?: string } | undefined {
    const coupons = item.couponInfo?.couponList || [];
    const best = coupons
      .filter((c) => (c.discount || 0) > 0)
      .sort((a, b) => (b.discount || 0) - (a.discount || 0))[0];
    if (!best) return undefined;
    return {
      text: best.quota ? `满${best.quota}减${best.discount}` : `立减${best.discount}元`,
      // 原样保留领券链接，供转链生成"二合一"推广链接使用 (不可 encode/decode)
      link: best.link,
    };
  }

  /** 补全跳转链接协议 (京粉返回的 materialUrl 形如 jingfen.jd.com/... 无协议头) */
  private toAbsoluteUrl(url?: string): string | undefined {
    if (!url) return undefined;
    if (/^https?:\/\//i.test(url)) return url;
    return `https://${url.replace(/^\/+/, '')}`;
  }

  private transformJDItems(items: JDRawGoods[]): Product[] {
    return items.map((item, index) => {
      const cat = this.categoryNames(item);
      const price = this.extractPrice(item);
      const coupon = this.extractCoupon(item);
      const specs = this.parseSpecs(item, cat);

      // 把真实信号写进 specs，让"可解释"有据可依
      if (item.goodCommentsShare) specs['好评率'] = `${item.goodCommentsShare}%`;
      if (item.comments) specs['评价数'] = `${item.comments}`;
      if (item.owner === 'g') specs['发货'] = '京东自营';
      if (coupon) specs['优惠券'] = coupon.text;

      return {
        // id 优先用 spuid: 同一商品在不同频道批次的 itemId 是变的 (实测 2314 条里
        // 916 条是同一商品的不同批次)，用 itemId 会让重复采集不断累积重复项。
        id: `jd_${item.spuid || item.skuId || item.itemId || index}`,
        name: item.skuName?.substring(0, 50) || '未知商品',
        brand: item.brandName || '未知品牌',
        category: this.mapCategory(cat),
        subCategory: cat.cid3 || cat.cid2 || item.categoryName || '',
        price,
        originalPrice: this.extractOriginalPrice(item, price),
        image: this.extractImage(item),
        tags: this.extractTags(item, cat),
        specs,
        // 好评率 0-100 → 0-5 评分标尺 (95% → 4.75)，避免破坏 0-5 量纲
        rating: item.goodCommentsShare
          ? Math.round(clamp(Number(item.goodCommentsShare) / 20, 0, 5) * 10) / 10
          : 4.5,
        salesCount: Number(item.inOrderCount30Days) || 0,
        scores: this.estimateScores(item),
        description: item.skuName?.substring(0, 80) || '',
        // 京粉的 materialUrl 需要补协议头才能跳转
        jdUrl: this.toAbsoluteUrl(item.materialUrl || item.shortUrl),
        // 领券链接原值 (转"二合一"推广链接时使用)
        couponUrl: coupon?.link,
        source: 'jd',
      };
    });
  }
}

// ============================================================
// 数据源工厂
// ============================================================
let _defaultSource: ProductDataSource | null = null;

export function getProductSource(): ProductDataSource {
  if (_defaultSource) return _defaultSource;

  // 按优先级尝试初始化真实数据源
  const taoKey = process.env.TAOBAO_API_KEY;
  const taoSecret = process.env.TAOBAO_API_SECRET;

  if (taoKey && taoSecret) {
    console.log('[ProductSource] Using Taobao API');
    _defaultSource = new TaobaoProductSource({
      apiKey: taoKey,
      apiSecret: taoSecret,
    });
    return _defaultSource;
  }

  const jdKey = process.env.JD_APP_KEY;
  const jdSecret = process.env.JD_APP_SECRET;

  if (jdKey && jdSecret) {
    const eliteId = process.env.JD_ELITE_ID ? parseInt(process.env.JD_ELITE_ID, 10) : undefined;
    const fixture = new FixtureProductSource();
    // 实时接口负责"新鲜"，本地数据集负责"类目覆盖" ——
    // 单次实时召回里 laptop 只有个位数(京粉是运营促销频道，无品类定向能力)，
    // 本地数据集有 30 条，合起来才够 CoT 排序挑得动。
    const sources: ProductDataSource[] = [
      new JDProductSource({
        appKey: jdKey,
        appSecret: jdSecret,
        endpoint: process.env.JD_API_ENDPOINT,
        eliteId: Number.isNaN(eliteId as number) ? undefined : eliteId,
        siteId: process.env.JD_SITE_ID,
      }),
    ];
    if (fixture.size > 0) sources.push(fixture);

    console.log(
      `[ProductSource] JD 实时接口 (eliteId=${eliteId ?? 1}, ` +
      `siteId=${process.env.JD_SITE_ID ? '已配置' : '未配置'}) + ` +
      `本地数据集 ${fixture.size} 条 (npm run harvest 更新)`
    );
    // Mock 只在前两者都召回不到时兜底 (例如 3C 品类数据集的覆盖依然偏薄)
    _defaultSource = new AggregateProductSource(sources, new MockProductSource());
    return _defaultSource;
  }

  const fixtureOnly = new FixtureProductSource();
  if (fixtureOnly.size > 0) {
    console.log(`[ProductSource] 本地京东数据集 ${fixtureOnly.size} 条 (未配置 API Key)`);
    _defaultSource = new AggregateProductSource([fixtureOnly], new MockProductSource());
    return _defaultSource;
  }

  console.log('[ProductSource] Using Mock data (no API keys configured)');
  _defaultSource = new MockProductSource();
  return _defaultSource;
}

/** 重置数据源 (用于运行时切换) */
export function resetProductSource(): void {
  _defaultSource = null;
}

/** 设置自定义数据源 */
export function setProductSource(source: ProductDataSource): void {
  _defaultSource = source;
}
