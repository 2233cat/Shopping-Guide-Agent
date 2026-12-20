# 智能导购 Agent · 项目历史与关键改动记录

> 电商智能导购 Agent（对话式购物推荐系统）— Next.js 14 全栈项目。
> 本文档记录从「纯规则引擎 Demo」到「接入 DeepSeek LLM」的演进过程、关键决策与待办事项。

---

## 一、项目概览

- **项目名**：intelligent-shopping-guide-agent（电商智能导购 Agent）
- **形态**：Next.js 14 App Router **全栈**项目（前端 + API 路由同进程，不分前后端部署，`npm run dev` 一条命令跑通）
- **定位**：对话式购物推荐 Demo —— 用户用自然语言描述需求（如「送女友生日礼物」「7000 以内的游戏本」），Agent 经「意图识别 → 精确/模糊分流 → 召回 → LLM 语义精选 + 加权排序 → 理由生成」输出 Top-3 推荐及可解释理由。

## 二、技术栈

| 层 | 技术 |
| --- | --- |
| 框架 | Next.js `^14.2.0`（App Router） |
| 前端 | React `^18.3.0` + Tailwind CSS `^3.4.4` |
| 语言 | TypeScript `^5.5.0` |
| LLM | DeepSeek（`deepseek-chat`，OpenAI 兼容 API，原生 `fetch` 调用，零额外依赖） |
| 商品数据 | 抽象层支持 Mock / 淘宝客 / 京东联盟 / 自定义 API + 本地采集数据集；默认优先真实京东数据，Mock 兜底 |

## 三、核心架构

**CoT（思维链）决策引擎** —— [lib/cot-engine.ts](lib/cot-engine.ts)：

```
Step1 标签解析  →  用户需求 → 品类 + 筛选标签
                同时判断「精确查询」（用户点名具体商品）或「模糊查询」（场景/品类）
Step2 商品召回  →  精确查询按商品名 grep；模糊查询从全量商品池宽召回（不做硬过滤）
Step3 语义精选 + 加权排序 → LLM 从候选中选 3-5 个（只返回 id），规则按场景权重排序
Step4 理由生成  →  把排序依据翻译成自然语言推荐理由
```

- **场景权重**：gift（颜值/口碑/实用/价格），3c（性能/价格/品牌/售后）。
- **LLM 接入点**：意图识别 + 语义精选 + 理由生成；规则负责粗召回与加权排序兜底（无 Key 时全链路可用）。
- **精确/模糊分流**：用户点名具体商品时只按商品名查，库中无对应项直接告知「没有」；只描述场景或品类时返回相关推荐。
- **回退策略**：无 Key / 调用报错时，自动回退到关键词规则 + 模板，页面不 500。

## 四、关键改动记录

### 2026-09-13 · 接入 DeepSeek LLM

- 新建 [lib/deepseek.ts](lib/deepseek.ts)：DeepSeek 客户端（fetch + JSON 模式 + 真实 `usage`）。
- [lib/intent-recognition.ts](lib/intent-recognition.ts) 新增 `recognizeIntentWithLLM`（意图识别 LLM 化，含防御性校验）。
- [lib/reason-generator.ts](lib/reason-generator.ts) 新增 `generateReasonsWithLLM`（理由生成 LLM 化，不足 3 条用模板补齐）。
- [app/api/chat/route.ts](app/api/chat/route.ts) 意图识别 LLM 优先 + 规则回退；Token 统计接入真实 usage。
- 范围：**本次仅 DeepSeek**（京东账号审批中，暂不接京东 API）。

### 2026-09-13 · Token 徽标真实化

- [components/ChatInterface.tsx](components/ChatInterface.tsx) 静态 Token 徽标改为展示**真实用量**（意图识别 / CoT 推理 / 理由生成 分段统计）。

### 2026-09-13 · 修复「推荐笔记本却第一是 iPhone」

- 根因：`step1TagParsing` 里通用「笔记本/电脑」品类误落入 `default: categories.push('laptop','phone')`，召回了手机。
- 修复：[lib/cot-engine.ts](lib/cot-engine.ts) 品类映射由精确 `switch` 改为 `includes` 匹配，通用笔记本只召回 `laptop`、不混入手机。

### 2026-09-13 · 修复「300 以内护肤品」推荐超预算

- 根因：商品库 0 条 ≤300 的护肤品 + 召回 `budget×1.5` + 候选 <3 时兜底丢掉价格过滤（硬塞 ¥2450 面霜）。
- 修复：① [lib/product-db.ts](lib/product-db.ts) 补 8 条 ≤300 美妆商品；② 兜底改为「预算内优先、越接近上限越好、超预算 2 倍宁缺毋滥」。

### 2026-09-15 · 京东适配器类目映射补齐（沿用京东分类树）

- 决策：**直接沿用京东三级分类树**做细粒度召回，不自建统一 taxonomy（避免过度设计 + 平台锁定，仅单平台场景下京东树最省最准）。
- [lib/product-source.ts](lib/product-source.ts) 的 `JDProductSource` 补齐占位：
  - `categoryNames(item)`：提取 cid1/cid2/cid3 类目名（兼容 `categoryInfo` 嵌套与平铺两种返回）。
  - `mapCategory(cat)`：一级类目名 → 8 个粗桶（`phone/laptop/digital/beauty/clothing/food/home`）。
  - `extractTags(item, cat)`：cid2/cid3 类目名 + 标题关键词 → 细粒度标签。
  - `parseSpecs(item, cat)`：类目信息写入 `specs` 便于展示。
- 效果：`category` 粗桶驱动场景/权重，`subCategory`/`tags`（京东三级类目名）驱动细粒度召回，与 `queryProducts` 的 `categories + tags` 过滤对接。

### 2026-09-16 · 接入京东联盟真实 API

- 新增 [lib/jd-api.ts](lib/jd-api.ts)：MD5 签名（`md5(secret + k1v1k2v2… + secret)`，ASCII 升序、空值跳过、32 位大写）、北京时间戳、响应解析（`error_response` → `<method>_response` → `result` JSON 串 → `result.code`）、`JDUnionError`（带 code）、`isJDPermissionError`。
- **签名踩坑**：`jd.union.open.*` 系列业务参数名必须是 `param_json`。用 `360buy_param_json` 会被网关判为「无效签名」(错误码 12)——服务端只在已知公共参数集合上验签，多出的字段名会让两侧签名串不一致。已实盘验证。
- [lib/product-source.ts](lib/product-source.ts) 的 `JDProductSource` 打通真实数据：
  - **通道 A** 关键词查询（`goods.query`，需权限）→ **通道 B** 京粉精选（`goods.jingfen.query`）。A 未开通或无结果时继续走 B，而不是直接返回空。
  - `transformJDItems` 补齐遗留占位：`rating` 由 `goodCommentsShare` 换算到 0–5 标尺；`scores` 六维按好评率/评论数/30天引单量/自营与否做**代理估算**（非实测值，代码内已注明）。
  - 类目映射拼接 cid1/cid2/cid3 全名（京东有时只给 `categoryName` 不给 `categoryInfo`）；先匹配电脑外设再匹配整机，避免「游戏本」落进 `digital`。
  - 类目**硬过滤**：一个都不命中就返回空交给 CoT 降级，不拿零食去凑笔记本的需求。
  - `getPromotionLink()` 实现二合一转链。
- **优惠券链接铁律**（用户明确要求，务必遵守）：转链时必须把搜索接口 `link` 字段返回的**原始优惠券链接**逐字传入，**切勿做任何 encode/decode**，否则转链校验失败。代码内已加注释，测试 `t5.js` 断言 `?`/`&` 未被转义。
- [components/ProductCard.tsx](components/ProductCard.tsx)：真实图片 URL 渲染（原生 `img` + `referrerPolicy="no-referrer"`，京东图片域名多变不做 `remotePatterns` 白名单；加载失败回退 emoji）+ 联盟跳转链接。
- 接口可用性用 `CircuitBreaker` 熔断（未开通/被拒时不再每次白跑），**带 30 分钟冷却**——权限批下来后无需重启服务自动生效。

### 2026-09-16 · 京粉实盘踩坑：排序参数会打挂接口

- `goods.jingfen.query` 传 `sortName`/`sort` 会返回**网关错误 67**；只传 `eliteId/pageIndex/pageSize` 稳定成功。已移除这两个字段（京粉本就是运营精选排序，排序交给下游 CoT 加权打分更可控）。

### 2026-09-16 · 京东数据落地为本地数据集（`npm run harvest`）

- **背景**：`goods.query` 权限需企业资质，本账号申请不下来；直接爬京东又走不通 ——
  实测 `club.jd.com` 直接返回 **HTTP 444 "The Request Forbidden"**、`search.jd.com` 返回 JS 挑战页拿不到 SKU、
  `item.jd.com` 返回通用占位页、`p.3.cn` 价格接口连接失败。绕过去要上代理池+无头浏览器，代价不值。
- 结论：**用已开通的 `goods.jingfen.query` 分页批量采集**，走官方接口、真实数据、字段齐全，落成本地 JSON。
- 新增 [scripts/harvest-jd.js](scripts/harvest-jd.js) + `npm run harvest`：7 个频道 × 最多 8 页，去重后写入
  [lib/data/jd-products.json](lib/data/jd-products.json)（1834 条，2.6MB，含图片/价格/优惠券/跳转链接）。
  可增量重跑（按 id 合并）。
- 新增两个数据源（[lib/product-source.ts](lib/product-source.ts)）：
  - `FixtureProductSource` — 读本地数据集。**用运行时 `readFileSync` 而非静态 import**：数据集是可选的，
    没跑过 harvest 时应静默降级，而不是让整个项目编译失败（静态 import 缺文件会直接报 TS2732，
    连采集脚本自己都跑不起来）；顺带避免 2.6MB 打进构建产物（首屏 JS 仍为 94.3 kB）。
  - `AggregateProductSource` — 合并实时接口与本地数据集并去重。fallback 语义是**候选不足时补齐**
    （`minResults=5`）而非"完全为空才用"：真实数据集里 laptop 只剩 1 条，只返回 1 个候选 CoT 没有排序空间。
- 抽出 `filterProducts` / `sortProductList` 到 [lib/product-db.ts](lib/product-db.ts)，Mock 与真实数据集共用同一套召回规则 ——
  否则换数据源会让 CoT 排序表现"看起来变了"，实际只是过滤规则不同。

### 2026-09-16 · 修复类目映射污染整机桶（严重）

采集回来的真实数据暴露了 `mapCategory` 的两个 bug，**修之前 `laptop` 桶 30 条里只有 1 条是真的笔记本**：

| 被误判成笔记本的实际商品 | 命中原因 |
| --- | --- |
| 标签打印设备、墨盒、相片纸、电脑包、考勤机、安防监控 | 拼接 `cid1+cid2+cid3` 后含一级类目名"**电脑**、办公" |
| **微蒸烤一体机** | 含"一体机"（烤箱被判成笔记本） |
| 手机贴膜、数据线、移动电源 | 含"手机"（父类目名"手机通讯"） |

修复要点（[lib/product-source.ts](lib/product-source.ts) `mapCategory`）：
1. **以三级类目 cid3 为准判定**，不再拼接 cid1+cid2+cid3 做子串匹配。
2. **配件/耗材判定排在整机之前**，且只在 3C 域内生效 —— 若全局生效，"**面膜**"会被"膜"抓成配件。
3. **整机判定不设 3C 域前置条件**：京东只给 `categoryName` 时 cid3 就是"游戏本""笔记本"这类词，
   它们本身不含"电脑"，套上域前置会整类漏判成 digital。

修完 `laptop` 30 → 1 条、`phone` 14 → 6 条。之前的"30 条笔记本"完全是 bug 的产物。

### 2026-09-16 · 修复 40% 数据重复（spuid）

京粉同一商品会在多个频道批次里重复出现，**每次的 `itemId` 都不同**，
按 itemId 去重时 2314 条里有 **916 条（40%）是重复商品**（且重跑采集会持续累积）。
改用京东的 `spuid`（商品级稳定标识，实测存在且稳定）作为去重键与商品 `id`：重复降至 46 条（2.5%），
且重跑采集不再累积。

### 2026-12-20 · 推荐准确度修复：精确/模糊分流 + 粗召回/LLM 精选

- **根因**：旧链路把召回阶段的类目/标签硬过滤当作相关性判断，LLM 只在入口解析意图、出口写理由。类目映射或标签词表一旦失真，正确商品会在 Step2 就被筛掉；例如旧数据集里 `digital` 桶 604 条里只有 10 条真是数码，京粉接口又会静默忽略 `keyword`。
- **精确查询**：`UserIntent.productTerm` 由 LLM 判定（无 Key 时回退 `lib/product-terms.ts` 词表）。`lib/product-db.ts` 的 `matchesKeyword` 只在结构化字段/长词标题中检索；`AggregateProductSource` 在聚合层二次校验 keyword。库中没有就返回 `notFound`，不拿同类商品或热销榜替补。
- **模糊查询**：`lib/product-ranking.ts` 提供二元组字面重合 + 意图关键词 + 类目/标签/预算的宽召回，取前 80 条候选（不做硬过滤）；`llmSelectProducts` 让 DeepSeek 从候选里只返回 id + 简短理由，服务端校验 id 必须存在于候选集，防幻觉；未配置 Key 或调用失败回退规则排序。
- **类目兜底**：`ProductCategory` 新增 `other`，`mapCategory` 的未匹配项不再全部落入 `digital`；重算数据集后 `digital` 604 → 17、`home` 664、`other` 275（`npm run remap` 可离线重算 category，无需重新采集）。
- **中文跨词误命中**：两字商品词（如「口红」）只匹配类目/品牌/标签，不做标题子串匹配，修复「进**口红**酒」「进**口红**毛丹」假命中。
- 验证：`npx tsc --noEmit`、`npm run build` 通过；本地数据集 1834 条真实商品。

## 五、当前状态

- ✅ DeepSeek 已接入并验证（意图识别 + 语义精选 + 理由生成走 LLM，真实 Token 用量上报；无 Key 时规则兜底）。
- ✅ 京东联盟已接入：实时接口（`jingfen.query`）+ 本地数据集 1834 条真实商品，两者聚合去重。
- ✅ 全量 `tsc --noEmit` 通过；`npm run build` 通过；京东相关单测覆盖签名、响应解析、字段转换、关键词与回退、转链、熔断器、数据源聚合、类目映射和数据集完整性。
- ✅ 精确查询（如「口红」「吹风机」）与模糊查询（如「送女友礼物」「推荐个数码产品」）已分流；精确查询无对应商品时如实提示，不降级凑数。
- ⚠️ **3C 品类真实数据很薄**：数据集里 `laptop` 仅 1 条、`phone` 6 条（京粉是运营促销频道，无品类定向能力）。
  已用 Mock 数据在候选不足时补齐；笔记本推荐目前基本靠 Mock。
- 🔒 `.env.local` 已配置 `DEEPSEEK_API_KEY`、`JD_APP_KEY`、`JD_APP_SECRET`、`JD_SITE_ID`（gitignore，服务端专用；**App Secret 绝不能加 `NEXT_PUBLIC_` 前缀**）。

## 六、待办

### 京东侧接口现状（实盘探测所得）

| 接口 | 状态 |
| --- | --- |
| `goods.jingfen.query` | ✅ 可用，但**频道流**：`keyword`/`cid1` 被静默忽略 |
| `goods.material.query` | ✅ 可用，同样**忽略 `keyword`**（笔记本/手机/口红/空输入返回完全相同的一批商品） |
| `category.goods.get` | ✅ 可用，但只返回**类目树**（84 个一级类目 id/name/parentId），不含商品 |
| `goods.query` | ⛔ 403（**需企业资质**，个人账号申请不下来） |
| `goods.promotiongoodsinfo.query`（商品详情） | ⛔ 403 |
| `goods.seckill.query` | ⛔ 403 |
| `goods.bigfield.query` | ⚠️ 网关错误 67，不可用 |
| `promotion.common.get`（转链） | ⚠️ 接口已开通，但推广位返回 2001701「不支持siteId用于此种方式推广」 |

**按品类/关键词取商品，京东侧唯一的路就是 `goods.query`，已被资质卡死。** 京粉是运营促销频道，
没有品类定向能力 —— 实测 7 个频道各 50 条全是「数码+食品+家居」杂货铺。

### 待办项

- **转链待解决**：`JD_SITE_ID=3108436996` 这个推广位不支持接口转链。
  需在「推广位管理」新建一个**网站类**推广位，或申请 `promotion.bysubunionid.get` 后改用社交转链。
  在此之前商品卡片直接跳京东原页面（代码已优雅降级，不报错）。
- `getById()` 之前依赖的 `promotiongoodsinfo` 是 403，现在由 `FixtureProductSource` 按 id 直接命中兜住。
- 关键词搜索权限开通后，代码**零改动**自动生效（通道 A 熔断带 30 分钟冷却会自动重试）。
- 美妆桶里混有「碘伏棉签」「儿童洗发水」等 —— 属京东自身类目体系（美妆个护）归类，
  不是映射 bug；若要优化应放在 CoT 排序层而非类目映射层。

## 七、关键设计决策备忘

1. **LLM 范围**：负责「意图识别 + 语义精选 + 理由生成」；规则负责粗召回与加权排序兜底，兼顾语义准确度与可解释性。
2. **回退优先**：所有 LLM 调用均有规则/模板兜底，无 Key 不报错、不 500。
3. **分类树策略**：单平台阶段沿用京东分类树；跨平台时再加「统一 taxonomy + 平台 cid 映射表」，京东 cid 届时即映射表 key。
4. **自动打标时机**：未来若引入 LLM 自动分类/打标，应放在**商品入库时（离线一次性）**，而非每次查询时，以省成本、保响应速度。
