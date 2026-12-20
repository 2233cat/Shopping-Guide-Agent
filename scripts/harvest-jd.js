// ============================================================
// 京东真实商品采集脚本 (离线一次性运行)
//
// 用途: 把京东联盟已开通接口里的真实商品拉下来，落成本地 JSON，
//       作为 FixtureProductSource 的数据源 —— 运行时不再依赖外网。
//
// 为什么不用爬虫: 京东对 item/search/club 等页面有硬反爬
//   (club.jd.com 直接返回 HTTP 444 "The Request Forbidden"，
//    search.jd.com 返回 JS 挑战页拿不到 SKU)，
//   而 jingfen.query 是官方接口、真实数据、字段齐全，更省事也更干净。
//
// 运行: npm run harvest
// 依赖: 需先由 npm script 用 tsc 把 lib/ 编译到 .harvest/
// ============================================================

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'lib', 'data', 'jd-products.json');
const LIB = path.join(ROOT, '.harvest', 'product-source.js');

// ---------- 配置 ----------
/** 京粉精选频道: 1=好券 2=精选 3=返利 4=1小时达 8=秒杀 10=? 15=? */
const ELITE_IDS = (process.env.HARVEST_ELITE_IDS || '1,2,3,4,8,10,15')
  .split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !Number.isNaN(n));
const PAGES = parseInt(process.env.HARVEST_PAGES || '8', 10);
const PAGE_SIZE = 50;          // 京粉 pageSize 上限 50
const DELAY_MS = 250;          // 请求间隔，别把接口打急了

// ---------- 读取 .env.local (不引入 dotenv 依赖) ----------
function loadEnv() {
  const file = path.join(ROOT, '.env.local');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*([^#]*)/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 合并进已存在的采集结果，这样重跑可以增量累积 */
function loadExisting() {
  if (!fs.existsSync(OUT_FILE)) return new Map();
  try {
    const prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    return new Map((prev.products || []).map((p) => [p.id, p]));
  } catch {
    console.warn('⚠️  已有数据文件解析失败，将重新采集');
    return new Map();
  }
}

async function main() {
  loadEnv();

  const appKey = process.env.JD_APP_KEY;
  const appSecret = process.env.JD_APP_SECRET;
  if (!appKey || !appSecret) {
    console.error('❌ 未配置 JD_APP_KEY / JD_APP_SECRET (.env.local)');
    process.exit(1);
  }
  if (!fs.existsSync(LIB)) {
    console.error(`❌ 找不到 ${LIB}\n   请用 npm run harvest 运行 (它会先编译 lib/)`);
    process.exit(1);
  }

  const { JDProductSource } = require(LIB);
  const { callJDApi } = require(path.join(ROOT, '.harvest', 'jd-api.js'));
  const source = new JDProductSource({ appKey, appSecret });
  const config = { appKey, appSecret };

  const collected = new Map();   // itemId/skuId -> raw
  let requests = 0;
  let errors = 0;

  console.log(`采集开始: ${ELITE_IDS.length} 个频道 × 最多 ${PAGES} 页\n`);

  for (const eliteId of ELITE_IDS) {
    let channelTotal = 0;
    let emptyStreak = 0;

    for (let page = 1; page <= PAGES; page++) {
      try {
        const items = await callJDApi(
          'jd.union.open.goods.jingfen.query',
          { goodsReq: { eliteId, pageIndex: page, pageSize: PAGE_SIZE } },
          config
        );
        requests++;

        if (!items.length) break;

        let fresh = 0;
        for (const item of items) {
          // 以 spuid 为准去重: 同一商品会在多个频道批次里重复出现，
          // 且每次的 itemId 都不同 (实测不用 spuid 会有 40% 是重复商品)
          const key = item.spuid || item.skuId || item.itemId;
          if (key && !collected.has(key)) { collected.set(key, item); fresh++; }
        }
        channelTotal += fresh;

        // 连续两页没有新商品，说明该频道翻到底了
        emptyStreak = fresh === 0 ? emptyStreak + 1 : 0;
        if (emptyStreak >= 2) break;

        await sleep(DELAY_MS);
      } catch (error) {
        errors++;
        console.warn(`  频道 ${eliteId} 第 ${page} 页失败: ${error.message.slice(0, 60)}`);
        break;
      }
    }
    console.log(`频道 ${String(eliteId).padStart(2)}: 新增 ${channelTotal} 条`);
  }

  console.log(`\n请求 ${requests} 次 (失败 ${errors})，本次新增 ${collected.size} 条`);

  // 转换成本应用的 Product 结构 (复用线上同一套 transform，保证字段一致)
  const products = source.transformJDItems([...collected.values()]);

  // 合并历史数据 (按 id 去重，新数据覆盖旧的，便于修正字段)
  const merged = loadExisting();
  const beforeCount = merged.size;
  let updated = 0;
  for (const p of products) {
    if (merged.has(p.id)) updated++;
    merged.set(p.id, p);
  }
  const all = [...merged.values()];
  const added = all.length - beforeCount;

  // ---------- 统计 ----------
  const byCategory = {};
  const bySource = {};
  const brands = new Set();
  for (const p of all) {
    byCategory[p.category] = (byCategory[p.category] || 0) + 1;
    bySource[p.source] = (bySource[p.source] || 0) + 1;
    if (p.brand && p.brand !== '未知品牌') brands.add(p.brand);
  }

  console.log(`\n合并后共 ${all.length} 条 (新增 ${added} 条，更新 ${updated} 条)`);
  console.log('品类分布:');
  for (const [cat, n] of Object.entries(byCategory).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${cat.padEnd(10)} ${String(n).padStart(4)}  ${'█'.repeat(Math.ceil(n / 10))}`);
  }
  console.log(`品牌 ${brands.size} 个 | ` +
    `有图片 ${all.filter((p) => /^https?:/.test(p.image)).length} | ` +
    `有价格 ${all.filter((p) => p.price > 0).length} | ` +
    `有优惠券 ${all.filter((p) => p.couponUrl).length} | ` +
    `有跳转链接 ${all.filter((p) => p.jdUrl).length}`);

  // ---------- 写盘 ----------
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify({
    harvestedAt: new Date().toISOString(),
    source: 'jd.union.open.goods.jingfen.query',
    note: '由 scripts/harvest-jd.js 生成，勿手工编辑。真实京东商品数据，仅用于本地开发/演示。',
    count: all.length,
    products: all,
  }, null, 2), 'utf8');

  const kb = (fs.statSync(OUT_FILE).size / 1024).toFixed(0);
  console.log(`\n✅ 已写入 ${path.relative(ROOT, OUT_FILE)} (${kb} KB)`);
}

main().catch((e) => { console.error('采集失败:', e); process.exit(1); });
