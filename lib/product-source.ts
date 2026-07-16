// ============================================================
// 商品数据源抽象层
// 支持: Mock数据 / 淘宝客API / 京东联盟API / 自定义API
// ============================================================

import { Product, ProductCategory } from './types';
import { queryProducts, getHotProducts, productDB } from './product-db';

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
}

// ============================================================
// Mock数据源 (内置24条商品, 始终可用)
// ============================================================
export class MockProductSource implements ProductDataSource {
  name = 'mock';

  async search(query: ProductQuery): Promise<ProductQueryResult> {
    const products = queryProducts({
      categories: query.categories,
      tags: query.tags,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      minRating: query.minRating,
    });

    let sorted = [...products];
    if (query.sortBy === 'sales') sorted.sort((a, b) => b.salesCount - a.salesCount);
    if (query.sortBy === 'price_asc') sorted.sort((a, b) => a.price - b.price);
    if (query.sortBy === 'price_desc') sorted.sort((a, b) => b.price - a.price);
    if (query.sortBy === 'rating') sorted.sort((a, b) => b.rating - a.rating);

    const limit = query.pageSize || 20;
    return {
      products: sorted.slice(0, limit),
      total: sorted.length,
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
export class JDProductSource implements ProductDataSource {
  name = 'jd';
  private appKey: string;
  private appSecret: string;

  constructor(config: { appKey: string; appSecret: string }) {
    this.appKey = config.appKey;
    this.appSecret = config.appSecret;
  }

  async isAvailable(): Promise<boolean> {
    return !!(this.appKey && this.appSecret);
  }

  async search(query: ProductQuery): Promise<ProductQueryResult> {
    if (!this.appKey || !this.appSecret) {
      return new MockProductSource().search(query);
    }

    try {
      const params: Record<string, any> = {
        method: 'jd.union.open.goods.jingfen.query',
        goodsReq: {
          keyword: query.keyword,
          pageSize: query.pageSize || 20,
          sortName: query.sortBy === 'sales' ? 'inOrderCount30Days' : 'goodComments',
        },
      };

      if (query.minPrice) params.goodsReq.pricefrom = query.minPrice;
      if (query.maxPrice) params.goodsReq.priceto = query.maxPrice;

      const data = await this.callJDAPI(params);
      const products = this.transformJDItems(data?.data || []);
      return { products, total: products.length, source: 'jd' };
    } catch (error) {
      console.warn('[JD API] Search failed, falling back to mock:', error);
      return new MockProductSource().search(query);
    }
  }

  async getHotProducts(_category?: string, limit = 5): Promise<Product[]> {
    const result = await this.search({ sortBy: 'sales', pageSize: limit });
    return result.products;
  }

  async getById(id: string): Promise<Product | null> {
    try {
      const params = {
        method: 'jd.union.open.goods.promotiongoodsinfo.query',
        skuIds: id,
      };
      const data = await this.callJDAPI(params);
      const items = this.transformJDItems(data?.data || []);
      return items[0] || null;
    } catch {
      return null;
    }
  }

  private async callJDAPI(params: Record<string, any>): Promise<any> {
    const body = JSON.stringify({
      ...params,
      app_key: this.appKey,
      format: 'json',
      v: '1.0',
      sign_method: 'md5',
      timestamp: new Date().toISOString(),
    });

    const response = await fetch('https://router.jd.com/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    return response.json();
  }

  private transformJDItems(items: any[]): Product[] {
    return items.map((item: any, index: number) => ({
      id: `jd_${item.skuId || index}`,
      name: item.skuName?.substring(0, 50) || '未知商品',
      brand: item.brandName || '未知品牌',
      category: 'digital' as ProductCategory,
      subCategory: item.categoryName || '',
      price: parseFloat(item.price || item.wlPrice || '0'),
      originalPrice: parseFloat(item.price || '0'),
      image: item.imageUrl || '📦',
      tags: [],
      specs: {},
      rating: parseFloat(item.goodCommentsShare || '4.5'),
      salesCount: parseInt(item.inOrderCount30Days || '0'),
      scores: { aesthetics: 8, reputation: 8, practicality: 8, performance: 8, brandValue: 8, afterSales: 8 },
      description: item.skuName?.substring(0, 80) || '',
    }));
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
    console.log('[ProductSource] Using JD API');
    _defaultSource = new JDProductSource({
      appKey: jdKey,
      appSecret: jdSecret,
    });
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
