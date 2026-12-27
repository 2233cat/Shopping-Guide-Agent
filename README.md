# 电商智能导购 Agent

> E-commerce Intelligent Shopping Guide Agent

基于 **Next.js 14 + TypeScript + Tailwind CSS + DeepSeek** 的对话式商品推荐系统。用户可以用自然语言描述购物需求，Agent 完成意图识别、必要的主动追问、CoT 决策、商品召回与语义精选，最后输出 Top-3 推荐及可解释的推荐理由。

项目面向两类核心场景：

- **送礼推荐**：如“送女朋友生日礼物”“给父母买点实用的”
- **3C 比价**：如“7000 元以内的游戏本”“推荐个拍照手机”

相关文档：

- [项目历史与关键改动记录](history.md)
- [原始需求与规划](plan.md)

## 功能特性

- **对话式交互**：聊天界面替代传统筛选器，单次推荐流程最多经历 2 次追问（全流程不超过 3 轮对话）。
- **意图识别与主动追问**：优先使用 DeepSeek 解析场景、预算、赠送对象、品类和具体商品词；LLM 不可用时自动回退到关键词规则。
- **精确查询 / 模糊查询分流**：
  - 用户点名具体商品（如“面膜”“吹风机”）时，只按商品名检索，**库中没有对应商品就明确提示，不拿同类商品凑数**。
  - 用户只描述场景或品类时，结合场景、预算和偏好给出相关推荐。
- **CoT 决策引擎**：按“标签解析 → 商品召回 → LLM 语义精选 + 场景权重排序 → 理由生成”展示完整推理过程。
- **可解释推荐理由**：每个商品附带总结型、对比型、避坑型三类理由气泡；支持 DeepSeek 生成与模板回退。
- **真实商品数据**：支持京东联盟实时数据源、本地采集的 1834 条真实商品数据集以及 Mock 兜底。
- **兜底机制**：低置信度、候选不足或外部接口失败时，自动降级为热门推荐并保留转人工入口。
- **Token 用量可视化**：展示真实 LLM Token 消耗，并区分意图识别 / CoT 推理 / 理由生成阶段。
- **响应式界面**：适配桌面端与移动端，支持快捷操作、推理 Loading 状态和商品跳转链接。

## 推荐链路

```text
用户输入
   │
   ▼
意图识别（DeepSeek 优先，关键词规则兜底）
   │  提取：场景 / 预算 / 对象 / 品类 / 商品词 / 置信度
   ▼
├── 精确查询（意图中识别到具体商品 productTerm）
│      Step2 按商品名检索
│      └── 无匹配：直接告知用户，不降级为同类或热销商品
│
└── 模糊查询（送礼 / 3C / 场景或品类描述）
       Step2 从商品池宽召回候选集（不做硬过滤）
       Step3 LLM 语义精选 + 场景权重排序
       Step4 生成推荐理由
   │
   ▼
Top-3 商品卡片 + 推荐理由气泡 + CoT 推理轨迹
```

### CoT 引擎的四个步骤

1. **标签解析**：判断精确查询或模糊查询，并提取品类、标签、预算和商品词。
2. **商品召回**：
   - 精确查询：按商品名 / 类目 / 品牌 / 标签匹配。
   - 模糊查询：使用二元组字面重合、意图关键词、类目、标签和预算进行宽召回，取前 80 条候选。
3. **语义精选 + 加权排序**：
   - LLM 从候选商品中最多挑选 5 个，只返回候选表内的商品 `id`；服务端校验 `id`，防止模型编造不存在的商品。
   - 送礼场景权重：颜值 30% + 口碑 25% + 实用性 20% + 价格 25%。
   - 3C 场景权重：性能 40% + 价格 35% + 品牌 15% + 售后 10%。
   - 未配置 DeepSeek 或 LLM 调用失败时，自动回退为规则排序。
4. **理由生成**：根据排序权重和商品信息生成推荐理由，不足时由模板补齐。

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 框架 | Next.js `^14.2.0`（App Router） |
| 前端 | React `^18.3.0` + Tailwind CSS `^3.4.4` |
| 语言 | TypeScript `^5.5.0` |
| LLM | DeepSeek（OpenAI 兼容 API，原生 `fetch`，无额外 SDK 依赖） |
| 商品数据 | 京东联盟 API + 本地采集 JSON + Mock 数据源 |
| 部署形态 | Next.js 全栈单进程（页面与 `/api/chat` 同进程） |

## 快速开始

### 环境要求

- Node.js 18.17 或更高版本
- npm

### 安装与启动

```bash
npm install
npm run dev
```

打开 <http://localhost:3000>。

首次打开页面会自动展示欢迎语和快捷操作按钮。可以直接输入以下测试语句：

- `送女朋友生日礼物`
- `7000元以内的游戏本`
- `推荐一款面膜`
- `想买个吹风机`

### 环境配置

项目默认读取 `.env.local`。该文件已被 `.gitignore` 忽略；**API Key 和 App Secret 仅用于服务端，不能加 `NEXT_PUBLIC_` 前缀，也不要提交到 Git**。

如果不配置任何 Key，项目仍可运行：

- 没有 `DEEPSEEK_API_KEY`：意图识别、语义精选、理由生成自动回退到规则 / 模板。
- 没有 `JD_APP_KEY` / `JD_APP_SECRET`：优先使用本地采集数据集 `lib/data/jd-products.json`，再回退到 Mock。

可选配置如下：

```dotenv
# DeepSeek（可选）
DEEPSEEK_API_KEY=your_deepseek_api_key
DEEPSEEK_MODEL=deepseek-chat
# DEEPSEEK_BASE_URL=https://api.deepseek.com

# 京东联盟（可选）
JD_APP_KEY=your_jd_app_key
JD_APP_SECRET=your_jd_app_secret
JD_SITE_ID=your_site_id
# JD_ELITE_ID=1
# JD_API_ENDPOINT=https://router.jd.com/api

# 淘宝客适配器（预留，可选）
# TAOBAO_API_KEY=your_app_key
# TAOBAO_API_SECRET=your_app_secret
# TAOBAO_ADZONE_ID=your_adzone_id
```

### 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动开发服务器（默认 3000 端口） |
| `npm run build` | 生产构建 |
| `npm run start` | 启动生产构建产物 |
| `npm run lint` | 运行 Next.js Lint |
| `npm run harvest` | 从京东联盟京粉精选频道采集真实商品并写入本地数据集 |
| `npm run remap` | 使用当前类目映射规则离线重算本地数据集，不需要重新采集 |

## 商品数据源

### 数据源优先级

商品数据通过 [lib/product-source.ts](lib/product-source.ts) 的抽象层接入：

1. 配置 `TAOBAO_API_KEY` / `TAOBAO_API_SECRET` 时使用淘宝客适配器（预留）。
2. 配置京东联盟凭据时，合并 **京东实时接口** 与 **本地采集数据集**。
3. 未配置京东凭据但存在本地数据集时，直接使用本地数据集。
4. 以上数据源都不可用时，使用内置 Mock 商品数据。

京东路径中，实时接口负责获取较新的频道商品，本地数据集负责扩大类目覆盖；Mock 数据仅在候选不足时补齐。

### 本地京东数据集

仓库内的 [lib/data/jd-products.json](lib/data/jd-products.json) 包含 **1834 条**真实京东商品数据，来源为京东联盟 `jd.union.open.goods.jingfen.query` 接口，包含图片、价格、优惠券、类目、评价数和跳转链接。

执行采集：

```bash
npm run harvest
```

- 需要 `.env.local` 中配置 `JD_APP_KEY` 和 `JD_APP_SECRET`。
- 默认采集 7 个京粉频道、最多 8 页，每页 50 条。
- 使用京东稳定商品标识 `spuid` 去重，支持增量合并，避免重复采集。
- 可通过 `HARVEST_ELITE_IDS`、`HARVEST_PAGES` 调整采集范围。

采集完成后，如调整过类目映射逻辑，可执行：

```bash
npm run remap
```

### 京东接口现状

- `jd.union.open.goods.jingfen.query`：当前实际可用的频道流接口；`keyword`、`cid1` 参数会被忽略，因此它不能按关键词精确搜索。
- `jd.union.open.goods.query`：按关键词检索商品的正确接口，但需要单独申请权限，且申请需要企业资质；当前代码已接入，权限未开通时会自动降级到京粉精选。
- 当前本地数据集中 3C 商品较少（`laptop` 1 条、`phone` 6 条），笔记本等场景会由 Mock 数据补齐。
- 转链接口 `jd.union.open.promotion.common.get` 已接入，但当前推广位可能返回 `2001701 不支持 siteId 用于此种方式推广`；此时商品卡片直接跳转京东原页面，不报错。

> 二合一转链接口要求将搜索接口返回的原始优惠券链接 `couponUrl` **原样透传**，不要进行任何 encode / decode 操作，否则会导致转链校验失败。

## API 说明

### `POST /api/chat`

请求体：

```json
{
  "message": "推荐一款面膜",
  "sessionId": "可选的会话 ID"
}
```

响应包含：

- `type`：`question`（需要追问）、`result`（推荐结果）、`fallback`（降级推荐）或 `welcome`
- `message`：Bot 展示文本
- `payload`：推荐商品、推荐理由、CoT 推理轨迹、快捷操作等
- `session`：当前会话状态
- `tokenUsage`：意图识别 / CoT / 理由生成阶段的 Token 统计
- `dataSource`：当前生效的商品数据源

示例：

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message":"推荐一款面膜"}'
```

## 项目结构

```text
app/
  api/chat/route.ts        # 对话 API、会话路由、Token 统计
  layout.tsx
  page.tsx
components/
  ChatInterface.tsx        # 对话主界面
  MessageBubble.tsx        # 消息气泡
  ProductCard.tsx          # 商品卡片与推荐理由
  ReasonBubble.tsx         # 推荐理由气泡
  LoadingState.tsx         # CoT 推理 Loading 状态
  FallbackDisplay.tsx      # 热门推荐与转人工兜底
lib/
  cot-engine.ts            # CoT 决策引擎
  intent-recognition.ts    # 意图识别、主动追问、LLM 意图规范化
  product-ranking.ts       # 粗召回 + LLM 语义精选
  product-source.ts        # 京东 / Mock / 本地数据集数据源抽象
  product-db.ts            # 商品过滤、关键词匹配、Mock 数据库
  jd-api.ts                # 京东联盟签名与接口调用
  deepseek.ts              # DeepSeek 客户端
  reason-generator.ts      # 推荐理由生成
  product-terms.ts         # 精确商品词表与兜底识别
  data/jd-products.json    # 本地采集的真实商品数据集
scripts/
  harvest-jd.js            # 京东商品离线采集脚本
  remap-categories.js      # 离线重算类目脚本
history.md                 # 关键改动记录与设计决策
plan.md                    # 原始需求与规划
```

## 设计决策

1. **LLM 与规则分工**：LLM 负责意图识别、语义精选和理由生成；规则负责宽召回、场景权重排序与全链路兜底，保证没有 API Key 时也能运行。
2. **精确查询不做同类替补**：用户点名要某个商品时，优先保证“说的是什么就查什么”；没有匹配项就明确告知，避免用同品类的商品掩盖召回失败。
3. **召回放宽、排序收紧**：召回阶段尽量保留可能相关的商品，相关性判断交给 LLM 语义精选；服务端校验 LLM 返回的商品 ID，避免幻觉商品进入结果。
4. **京东分类树优先**：单平台阶段沿用京东三级类目体系，并通过 `remap` 脚本支持类目映射离线演进。
5. **所有外部调用都可回退**：DeepSeek、京东接口、转链接口失败时不会让页面 500，而是回退到规则、本地数据或 Mock。
6. **真实 Token 统计**：LLM 调用使用接口返回的 `usage` 更新 Token 统计；模板模式保留模板节省的展示口径。

## 已知限制

- 当前会话存储在进程内 `Map` 中，仅适合本地 Demo；生产环境应替换为 Redis 或数据库。
- 京东联盟 `goods.query` 需要企业资质；在没有该权限的情况下，关键词搜索会降级到京粉频道流。
- 京粉精选属于运营促销频道，类目分布不均匀，3C 真实商品覆盖仍然偏少。
- 本地数据集中的价格、优惠券和库存信息有时效性，仅用于功能验证与演示，不代表实时交易数据。
- 当前推荐评估口径记录在 [plan.md](plan.md)；工程已提供推理耗时和 Token 统计，可继续扩展自动化评测脚本。

## License

[MIT](LICENSE)
