// ============================================================
// 离线重算数据集里的 category 字段 (离线一次性运行)
//
// 背景: 采集时用的是旧的 mapCategory，它把一切没匹配上的类目兜底成 'digital' ——
// 604 条"数码"里只有 10 条真是数码(其余是牙刷/牙膏/马桶/燕窝/图书)。
//
// 改了规则之后不需要重新采集: parseSpecs 已经把京东三级类目名存进了 specs，
// 用它反推原始类目、走一遍新的 mapCategory 即可。商品名/价格/链接都不动。
//
// 运行: npm run remap
// ============================================================

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'lib', 'data', 'jd-products.json');
const LIB = path.join(ROOT, '.harvest', 'product-source.js');

function main() {
  if (!fs.existsSync(LIB)) {
    console.error(`❌ 找不到 ${LIB}\n   请用 npm run remap 运行 (它会先编译 lib/)`);
    process.exit(1);
  }
  if (!fs.existsSync(DATA_FILE)) {
    console.error(`❌ 找不到 ${DATA_FILE}\n   请先跑 npm run harvest 采集数据`);
    process.exit(1);
  }

  const { JDProductSource } = require(LIB);
  const source = new JDProductSource({ appKey: 'k', appSecret: 's' });

  const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  const before = {};
  const after = {};
  let changed = 0;

  for (const p of data.products) {
    before[p.category] = (before[p.category] || 0) + 1;

    // 从 specs 还原类目名 (cid2 是有则存、无则缺)
    const cat = {
      cid1: p.specs?.['一级类目'] || '',
      cid2: p.specs?.['二级类目'] || '',
      cid3: p.specs?.['类目'] || '',
    };
    // 复用线上同一个 transform，保证重算结果与下次采集完全一致
    const fresh = source.transformJDItems([{ skuName: p.name, categoryInfo: {
      cid1Name: cat.cid1, cid2Name: cat.cid2, cid3Name: cat.cid3,
    } }])[0];

    if (fresh.category !== p.category) changed++;
    p.category = fresh.category;
    after[p.category] = (after[p.category] || 0) + 1;
  }

  console.log(`重算 ${data.products.length} 条，category 变化 ${changed} 条\n`);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  console.log('品类         改前 → 改后');
  for (const k of keys) {
    console.log(`  ${k.padEnd(10)} ${String(before[k] || 0).padStart(5)} → ${String(after[k] || 0).padStart(5)}`);
  }

  data.remappedAt = new Date().toISOString();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  console.log(`\n✅ 已写回 ${path.relative(ROOT, DATA_FILE)}`);
}

main();
