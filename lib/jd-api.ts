// ============================================================
// 京东联盟 API 客户端
// 参考: https://union.jd.com/openPlatform/api
// 使用原生 fetch + Node crypto，零额外依赖
// 失败时抛异常，由上层回退到 Mock
// ============================================================

import { createHash } from 'crypto';

/** 京东联盟公共网关 (正式环境) */
const DEFAULT_JD_ENDPOINT = 'https://router.jd.com/api';

export interface JDApiConfig {
  appKey: string;
  appSecret: string;
  endpoint?: string;
}

/** 京东联盟商品原始结构 (goods.query / jingfen.query 单条) */
export interface JDRawGoods {
  skuId?: number | string;
  /**
   * 商品级稳定标识 (数字型)。同一商品在不同频道批次里 itemId 会变，
   * 但 spuid 不变 —— 去重和生成 id 都要以它为准，否则重复采集会不断累积重复项。
   */
  spuid?: number | string;
  /** 京粉精选返回的商品标识 (批次哈希，代替 skuId；同一商品可能对应多个) */
  itemId?: string;
  skuName?: string;
  brandName?: string;
  /** 价格信息 (goods.query / jingfen.query 返回) */
  priceInfo?: {
    price?: number;
    lowestPrice?: number;
    lowestCouponPrice?: number;
  };
  /** 图片信息 */
  imageInfo?: { imageList?: { url?: string }[] };
  /** 平铺图片 (部分接口/转链接口直接返回) */
  imageUrl?: string;
  imgUrl?: string;
  /** 类目信息 (兼容嵌套与平铺两种返回结构) */
  categoryInfo?: {
    cid1?: number;
    cid2?: number;
    cid3?: number;
    cid1Name?: string;
    cid2Name?: string;
    cid3Name?: string;
  };
  categoryName?: string;
  cid1Name?: string;
  cid2Name?: string;
  cid3Name?: string;
  /** 好评率 0-100 */
  goodCommentsShare?: number;
  /** 评论数 */
  comments?: number;
  /** 30天引单量 */
  inOrderCount30Days?: number;
  /** 佣金信息 */
  commissionInfo?: { commission?: number; commissionShare?: number };
  /** 优惠券信息 */
  couponInfo?: {
    couponList?: {
      bindType?: number;
      discount?: number; // 券面额 (元)
      quota?: number;    // 满减门槛 (元)
      link?: string;     // 领券链接
    }[];
  };
  /** g=自营, p=pop */
  owner?: string;
  shopInfo?: { shopName?: string; shopId?: number };
  /** 推广链接 (转链接口/部分查询返回) */
  materialUrl?: string;
  shortUrl?: string;
  /** 平铺价格 (转链接口返回) */
  price?: number;
}

/** 京东联盟业务响应体 (result 字符串解析后的结构) */
interface JDUnionResult {
  code?: number;
  message?: string;
  data?: JDRawGoods[];
}

/** 京东联盟调用错误 (带 code，便于上层识别「无访问权限」等情况) */
export class JDUnionError extends Error {
  code?: number | string;
  constructor(message: string, code?: number | string) {
    super(message);
    this.name = 'JDUnionError';
    this.code = code;
  }
}

/** 是否为「无访问权限」类错误 (该应用未开通对应接口) */
export function isJDPermissionError(error: unknown): boolean {
  return error instanceof JDUnionError && String(error.code) === '403';
}

/** 生成北京时间 (GMT+8) 时间戳，格式 yyyy-MM-dd HH:mm:ss */
function beijingTimestamp(): string {
  const now = new Date();
  const bj = new Date(now.getTime() + (now.getTimezoneOffset() + 480) * 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${bj.getFullYear()}-${pad(bj.getMonth() + 1)}-${pad(bj.getDate())} `
    + `${pad(bj.getHours())}:${pad(bj.getMinutes())}:${pad(bj.getSeconds())}`;
}

/**
 * 生成京东联盟 MD5 签名 (32位大写)
 * 规则: md5( app_secret + key1value1 + key2value2 + ... + app_secret )
 * - 排除 sign 自身
 * - key 按字典序升序
 * - 空值参数不参与签名
 * - key/value 直接拼接，无 "=" / "&" 分隔符
 * - value 使用原始值 (不 urlencode)
 */
export function signJDRequest(params: Record<string, string>, appSecret: string): string {
  const keys = Object.keys(params)
    .filter((k) => k !== 'sign')
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort();

  const base = appSecret + keys.map((k) => `${k}${params[k]}`).join('') + appSecret;
  return createHash('md5').update(base, 'utf8').digest('hex').toUpperCase();
}

/**
 * 调用京东联盟接口，返回商品数组 (自动解析嵌套的 result JSON 字符串)
 * @param method 接口名，如 jd.union.open.goods.query
 * @param businessParams 业务参数对象，序列化后放入 360buy_param_json
 */
export async function callJDApi(
  method: string,
  businessParams: Record<string, unknown>,
  config: JDApiConfig
): Promise<JDRawGoods[]> {
  const endpoint = config.endpoint || DEFAULT_JD_ENDPOINT;

  const publicParams: Record<string, string> = {
    method,
    app_key: config.appKey,
    timestamp: beijingTimestamp(),
    format: 'json',
    v: '1.0',
    sign_method: 'md5',
    // jd.union.open.* 系列的业务参数名必须是 param_json。
    // 用 360buy_param_json 会被网关判为「无效签名」(错误码 12) ——
    // 因为服务端只在已知公共参数集合上验签，多出来的字段名会导致两侧签名串不一致。
    param_json: JSON.stringify(businessParams),
  };

  const sign = signJDRequest(publicParams, config.appSecret);

  const formBody = Object.entries({ ...publicParams, sign })
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body: formBody,
  });

  if (!resp.ok) {
    throw new Error(`京东联盟 HTTP ${resp.status}`);
  }

  const json = await resp.json();

  // 平台级错误响应
  if (json?.error_response) {
    const err = json.error_response;
    throw new Error(`京东联盟错误 ${err.code}: ${err.zh_desc || err.en_desc || '未知错误'}`);
  }

  // 业务响应包一层 <method>_response (点号转下划线)
  const responseKey = method.replace(/\./g, '_') + '_response';
  const response = json?.[responseKey] ?? json;

  // 接口级错误码 (0/200 为成功)
  const respCode = String(response?.code ?? '0');
  if (respCode !== '0' && respCode !== '200') {
    throw new JDUnionError(
      `京东联盟接口 code=${respCode}: ${response?.zh_desc || response?.result || ''}`,
      respCode
    );
  }

  // result 可能是 JSON 字符串，也可能是对象
  const raw = response?.result;
  let result: JDUnionResult;
  if (typeof raw === 'string') {
    result = JSON.parse(raw);
  } else if (raw && typeof raw === 'object') {
    result = raw as JDUnionResult;
  } else {
    result = {};
  }

  if (result.code !== undefined && result.code !== 200) {
    throw new JDUnionError(
      `京东联盟业务 code=${result.code}: ${result.message || ''}`,
      result.code
    );
  }

  return Array.isArray(result.data) ? result.data : [];
}
